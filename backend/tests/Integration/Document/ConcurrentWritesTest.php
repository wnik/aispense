<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\ClientProcess;
use App\Tests\Integration\Support\DatabaseLock;
use App\Tests\Integration\Support\SampleFiles;
use Symfony\Component\Uid\Uuid;

/**
 * Concurrent clients, each in its own process with its own database connection, as concurrent
 * browsers are. A second MySQL session (DatabaseLock) holds them at a chosen statement, so the
 * race always happens, in a known order. Their requests commit; every test uses its own user.
 */
final class ConcurrentWritesTest extends DocumentTestCase
{
    private const string TAX_ID = '7791011327';

    private string $email;

    protected function setUp(): void
    {
        parent::setUp();
        $this->email = 'race-'.bin2hex(random_bytes(6)).'@example.com';
        ClientProcess::run($this->script([], createUser: true));
    }

    /**
     * FR-12, NFR-17, NFR-16: two uploads with the same key race to the insert after both stored
     * their file. One document is created, the other request replays it, and the loser's insert
     * (a real duplicate-key violation) takes its stored file with it.
     */
    public function testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile(): void
    {
        $key = Uuid::v4()->toRfc4122();
        $lock = DatabaseLock::open();
        $lock->hold(
            'SELECT id FROM documents WHERE owner_id = ? AND idempotency_key = ? FOR UPDATE',
            [$lock->userId($this->email), Uuid::fromString($key)->toBinary()],
        );
        $upload = $this->script([ClientProcess::upload(SampleFiles::png(), 'receipt.png', $key)]);
        $clients = [ClientProcess::start($upload), ClientProcess::start($upload)];
        try {
            $lock->waitForBlocked('INSERT INTO documents', 2);
            self::assertCount(2, $this->storedFiles(), 'Both requests stored their file before the insert.');
        } finally {
            $lock->release();
        }
        $responses = array_merge($clients[0]->responses(), $clients[1]->responses());

        $statuses = array_column($responses, 'status');
        sort($statuses);
        self::assertSame([200, 201], $statuses);
        self::assertSame($this->body($this->nth($responses, 0))['id'] ?? null, $this->body($this->nth($responses, 1))['id'] ?? null);
        $replayed = 200 === $this->nth($responses, 0)['status'] ? $this->nth($responses, 0) : $this->nth($responses, 1);
        self::assertSame('true', $replayed['headers']['idempotent-replayed'] ?? null);
        self::assertCount(1, $this->storedFiles(), 'The losing request removed its file.');
        self::assertCount(1, $this->listed('/api/documents'));
    }

    /**
     * FR-36: two requests adding the same seller (same NIP) at the same time give one vendor.
     */
    public function testConcurrentCreationOfTheSameVendorGivesOneVendor(): void
    {
        $lock = DatabaseLock::open();
        $lock->hold('SELECT id FROM vendors WHERE owner_id = ? AND tax_id = ? FOR UPDATE', [$lock->userId($this->email), self::TAX_ID]);
        $create = $this->script([['method' => 'POST', 'uri' => '/api/vendors', 'json' => ['name' => 'Jeronimo Martins', 'taxId' => 'PL '.self::TAX_ID]]]);
        $clients = [ClientProcess::start($create), ClientProcess::start($create)];
        try {
            $lock->waitForBlocked('INSERT INTO vendors', 2);
        } finally {
            $lock->release();
        }
        $responses = array_merge($clients[0]->responses(), $clients[1]->responses());

        $statuses = array_column($responses, 'status');
        sort($statuses);
        self::assertSame([200, 201], $statuses);
        self::assertSame($this->body($this->nth($responses, 0))['id'] ?? null, $this->body($this->nth($responses, 1))['id'] ?? null);
        self::assertCount(1, $this->listed('/api/vendors'));
    }

    /**
     * NFR-16: a lines write that fails half way (its connection is lost after the items were
     * deleted) leaves the previous items and VAT lines unchanged.
     */
    public function testAFailedLinesWriteLeavesThePreviousLines(): void
    {
        $documentId = $this->documentWithOneItemAndOneVatLine();
        $lock = DatabaseLock::open();
        $lock->hold('SELECT id FROM document_vat_lines WHERE document_id = ? FOR UPDATE', [Uuid::fromString($documentId)->toBinary()]);
        $items = array_map(static fn (string $name): array => self::item($name), ['A', 'B', 'C']);
        $client = ClientProcess::start($this->script([['method' => 'PUT', 'uri' => '/api/documents/'.$documentId.'/lines', 'json' => ['items' => $items, 'vatLines' => []]]]));
        try {
            $blocked = $lock->waitForBlocked('DELETE FROM document_vat_lines', 1);
            $lock->kill($blocked[0] ?? self::fail('No blocked session.'));
        } finally {
            $lock->release();
        }

        $failed = $this->nth($client->responses(), 0);
        self::assertSame(500, $failed['status'], $failed['body']);
        self::assertSame(500, $this->body($failed)['code'] ?? null);
        $document = $this->body($this->nth(ClientProcess::run($this->script([['method' => 'GET', 'uri' => '/api/documents/'.$documentId]])), 0));
        self::assertSame(['Chleb'], array_column($this->listOf($document, 'items'), 'description'));
        self::assertSame(['23'], array_column($this->listOf($document, 'vatLines'), 'rate'));
    }

    private function documentWithOneItemAndOneVatLine(): string
    {
        $setup = ClientProcess::run($this->script([
            ClientProcess::upload(SampleFiles::png(), 'receipt.png', Uuid::v4()->toRfc4122()),
            ['method' => 'POST', 'uri' => '/api/vendors', 'json' => ['name' => 'Biedronka']],
            ['method' => 'GET', 'uri' => '/api/categories'],
        ]));
        $documentId = $this->body($this->nth($setup, 0))['id'] ?? null;
        $vendorId = $this->body($this->nth($setup, 1))['id'] ?? null;
        self::assertIsString($documentId);
        $categoryId = $this->listOf($this->body($this->nth($setup, 2)), 'items')[0]['id'] ?? null;
        $details = ['amount' => '10.00', 'currency' => 'PLN', 'expenseDate' => '2026-11-30', 'vendorId' => $vendorId, 'categoryId' => $categoryId];
        $lines = ['items' => [self::item('Chleb')], 'vatLines' => [['rate' => '23', 'net' => '8.13', 'vat' => '1.87', 'gross' => '10.00']]];
        $written = ClientProcess::run($this->script([
            ['method' => 'PUT', 'uri' => '/api/documents/'.$documentId.'/details', 'json' => $details],
            ['method' => 'PUT', 'uri' => '/api/documents/'.$documentId.'/lines', 'json' => $lines],
        ]));
        self::assertSame([200, 200], array_column($written, 'status'), implode('', array_column($written, 'body')));

        return $documentId;
    }

    /**
     * @return array<string, string>
     */
    private static function item(string $description): array
    {
        return ['description' => $description, 'quantity' => '1', 'unitPrice' => '10.00', 'lineTotal' => '10.00'];
    }

    /**
     * @param list<array<string, mixed>> $requests
     *
     * @return array{email: string, password: string, createUser: bool, requests: list<array<string, mixed>>}
     */
    private function script(array $requests, bool $createUser = false): array
    {
        return ['email' => $this->email, 'password' => self::PASSWORD, 'createUser' => $createUser, 'requests' => $requests];
    }

    /**
     * The items of a list endpoint, read by a client process (it sees the committed rows).
     *
     * @return list<array<mixed>>
     */
    private function listed(string $uri): array
    {
        $response = $this->nth(ClientProcess::run($this->script([['method' => 'GET', 'uri' => $uri]])), 0);
        self::assertSame(200, $response['status'], $response['body']);

        return $this->listOf($this->body($response), 'items');
    }

    /**
     * @param array<mixed> $values
     *
     * @return list<array<mixed>>
     */
    private function listOf(array $values, string $key): array
    {
        $list = $values[$key] ?? null;
        self::assertIsArray($list);

        /** @var list<array<mixed>> $list */
        return $list;
    }

    /**
     * The response to a client's request number $index.
     *
     * @param list<array{status: int, headers: array<string, string>, body: string}> $responses
     *
     * @return array{status: int, headers: array<string, string>, body: string}
     */
    private function nth(array $responses, int $index): array
    {
        return $responses[$index] ?? self::fail(\sprintf('No response to request %d.', $index));
    }

    /**
     * @param array{status: int, headers: array<string, string>, body: string} $response
     *
     * @return array<mixed>
     */
    private function body(array $response): array
    {
        $body = json_decode($response['body'], true, flags: \JSON_THROW_ON_ERROR);
        self::assertIsArray($body);

        return $body;
    }

    /**
     * @return list<string>
     */
    private function storedFiles(): array
    {
        $files = glob($this->documentsDir().'/*/*/*.png');

        return false === $files ? [] : $files;
    }
}
