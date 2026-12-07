<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\RecordingLogger;
use App\Tests\Integration\Support\SampleFiles;
use Stringable;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use UnitEnum;

/**
 * Uploads are rate limited per user, a storage failure leaves no document behind, and the logs
 * of the document endpoints carry ids only, no personal data.
 */
final class UploadSafetyTest extends DocumentTestCase
{
    /** @var list<array{level: string, message: string, context: array<mixed>}> */
    private array $records = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testUploadsAreLimitedPerUser(): void
    {
        $this->exhaustUserLimit('document_upload_user', 'anna@example.com', 200);

        $this->upload(SampleFiles::png());

        $this->assertProblem(429, 'rate_limited');
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame([], $this->listedIds());

        $this->signInAsNewUser('bob@example.com');
        self::assertSame(201, $this->upload(SampleFiles::png())->getStatusCode(), 'Limits of different users are independent.');
    }

    public function testAStorageFailureIsAStructuredErrorAndLeavesNoDocument(): void
    {
        // A plain file where the documents folder should be: no month folder can be created.
        file_put_contents($this->documentsDir(), 'not a folder');

        $response = $this->upload(SampleFiles::png());

        $this->assertErrorJson(500, $response);
        self::assertStringNotContainsString($this->documentsDir(), (string) $response->getContent());
        self::assertSame([], $this->listedIds());
    }

    /**
     * NFR-11: every write and every failure a client can cause is logged with ids; none of the
     * data the user entered appears in any record from info up. The e-mail and password appear
     * neither in the application's own events nor at warning or above (as SessionLoggingTest
     * checks); Symfony Security names the user in an info record that production does not write.
     */
    public function testTheLogsHoldIdsButNoPersonalData(): void
    {
        $key = 'b0c4e1d2-0000-4000-8000-5ec2e7a11e57';
        $id = $this->json($this->logged($this->upload(SampleFiles::png(), 'Jan Kowalski PESEL 85010112345.png', $key, ['kind' => 'invoice'])))['id'] ?? null;
        self::assertIsString($id);
        $this->logged($this->upload(SampleFiles::png(), 'Jan Kowalski PESEL 85010112345.png', $key, ['kind' => 'invoice']));
        $this->assertProblem(409, 'idempotency_key_conflict', response: $this->logged($this->upload(SampleFiles::jpeg(), 'other.jpg', $key)));

        $address = ['street' => 'ul. Tajemnicza 77', 'postalCode' => '02-777', 'city' => 'Zakopane', 'country' => 'PL'];
        $this->logged($this->send('PATCH', '/api/documents/'.$id, [
            'documentNumber' => 'FV/2026/SECRET/9',
            'placeOfPurchase' => $address,
            'buyer' => ['name' => 'Jan Kowalski', 'taxId' => '5261040828', 'address' => $address],
        ]));
        $vendor = $this->json($this->logged($this->send('POST', '/api/vendors', ['name' => 'Sklep Pani Zofii', 'taxId' => '7791011327', 'address' => $address])))['id'] ?? null;
        $category = $this->json($this->logged($this->send('POST', '/api/categories', ['name' => 'Prezenty dla Zofii'])))['id'] ?? null;
        $details = ['amount' => '987.65', 'currency' => 'PLN', 'expenseDate' => '2026-11-30', 'vendorId' => $vendor, 'categoryId' => $category];
        $this->assertProblem(422, 'validation_failed', response: $this->logged($this->send('PUT', '/api/documents/'.$id.'/details', ['amount' => '-987.65'] + $details)));
        self::assertSame(200, $this->logged($this->send('PUT', '/api/documents/'.$id.'/details', $details))->getStatusCode());
        $this->logged($this->send('PUT', '/api/documents/'.$id.'/lines', ['items' => [
            ['description' => 'Pierścionek zaręczynowy', 'quantity' => '1', 'unitPrice' => '987.65', 'lineTotal' => '987.65'],
        ]]));
        $this->logged($this->send('DELETE', '/api/documents/'.$id));
        $this->assertProblem(404, 'not_found', response: $this->logged($this->send('DELETE', '/api/documents/'.$id)));

        $all = $this->encoded($this->records);
        foreach (['document.uploaded', 'document.upload_replayed', 'document.upload_conflict', 'document.updated', 'vendor.resolved', 'category.resolved', 'document.details_completed', 'document.lines_replaced', 'document.deleted', $id] as $expected) {
            self::assertStringContainsString($expected, $all);
        }
        foreach (['Kowalski', '85010112345', '5261040828', 'Zofii', '7791011327', 'Tajemnicza', '02-777', 'Zakopane', 'SECRET', '987.65', 'Pierścionek', $key, self::PASSWORD] as $entered) {
            self::assertStringNotContainsString($entered, $all);
        }
        self::assertDoesNotMatchRegularExpression('/[:,\[]"?98765"?[,}\]]/', $all, 'The amount in minor units is not logged.');
        $applicationAndReported = array_filter(
            $this->records,
            static fn (array $record): bool => 1 === preg_match('/^[a-z]+\.[a-z_]+$/', $record['message']) || !\in_array($record['level'], ['info', 'notice'], true),
        );
        self::assertStringNotContainsString('anna@example.com', $this->encoded($applicationAndReported));
    }

    /**
     * Keeps the records of the request that gave this response (the logger lives as long as one
     * kernel boot) from info up. Debug records come only from Doctrine's SQL logging, which
     * DoctrineBundle enables with kernel.debug, so never in production.
     */
    private function logged(Response $response): Response
    {
        $logger = static::getContainer()->get('logger');
        self::assertInstanceOf(RecordingLogger::class, $logger);
        foreach ($logger->all() as $record) {
            if ('debug' !== $record['level']) {
                $this->records[] = $record;
            }
        }

        return $response;
    }

    /**
     * @param array<mixed> $records
     */
    private function encoded(array $records): string
    {
        array_walk_recursive($records, $this->asWritten(...));

        return json_encode(array_values($records), \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE);
    }

    /**
     * A context value as a log formatter writes it: enums by name, exceptions with their message,
     * other objects by their string form or class.
     */
    private function asWritten(mixed &$value): void
    {
        $value = match (true) {
            $value instanceof UnitEnum => $value->name,
            $value instanceof Throwable => $value::class.': '.$value->getMessage(),
            $value instanceof Stringable => (string) $value,
            \is_object($value) => $value::class,
            default => $value,
        };
    }

    /**
     * @return list<mixed>
     */
    private function listedIds(): array
    {
        $this->client->request('GET', '/api/documents');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);

        return array_column($items, 'id');
    }
}
