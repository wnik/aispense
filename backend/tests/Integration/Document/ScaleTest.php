<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\QueryLog;
use App\Tests\Integration\Support\SampleFiles;
use Symfony\Component\HttpFoundation\Response;

/**
 * NFR-27, NFR-28, NFR-30: over generated data (thousands of documents and items of several
 * owners, created through the API) every query path of the Document endpoints is served by the
 * index the architecture names and none by a full scan, and the endpoints stay within the
 * latency budgets at p95 (reads ≤ 200 ms, writes ≤ 300 ms). The figures go to a report
 * (SCALE_REPORT, default var/scale-report.txt) so the measurement can be re-run and compared.
 *
 * The timings are taken in the test kernel (debug, query log, the rolled-back transaction, a
 * kernel reboot per request), so they are an upper bound of the production figures.
 */
final class ScaleTest extends DocumentTestCase
{
    private const int OWNERS = 3;
    private const int DOCUMENTS_PER_OWNER = 700;
    private const int DOCUMENTS_WITH_ITEMS = 10;
    private const int ITEMS_PER_DOCUMENT = 200;
    private const int VENDORS_PER_OWNER = 20;
    private const int RUNS = 40;
    private const int READ_BUDGET_MS = 200;
    private const int WRITE_BUDGET_MS = 300;
    private const string OWNER = 'scale-0@example.com';

    /** @var list<string> the documents of the measured owner, oldest first */
    private array $documents = [];

    /** @var list<string> */
    private array $vendors = [];

    /** @var list<string> */
    private array $categories = [];

    /** @var list<string> */
    private array $report = [];

    public function testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets(): void
    {
        for ($owner = self::OWNERS - 1; $owner >= 0; --$owner) {
            $this->generateOwner($owner);
        }

        $this->assertQueryPathsUseTheirIndexes();
        $this->assertLatencyBudgets();
    }

    /**
     * Creates the owner's vendors, own categories and documents; completes every second document
     * and gives the newest ones 200 items each. The last owner generated (0) is measured.
     */
    private function generateOwner(int $owner): void
    {
        $email = 'scale-'.$owner.'@example.com';
        $this->client->setServerParameter('REMOTE_ADDR', '10.0.0.'.($owner + 1));
        $this->signInAsNewUser($email);
        $this->vendors = [];
        for ($index = 0; $index < self::VENDORS_PER_OWNER; ++$index) {
            $this->vendors[] = $this->vendorId('Vendor '.$owner.'-'.$index, 0 === $index % 2 ? $this->taxId($owner * 100 + $index) : null);
        }
        $this->categories = [$this->categoryId('groceries', 'food'), $this->categoryId('fuel', 'transport'), $this->categoryId('transport'), $this->ownCategory('Own '.$owner)];
        $this->documents = [];
        for ($index = 0; $index < self::DOCUMENTS_PER_OWNER; ++$index) {
            if (0 === $index % 150) {
                $this->resetUserLimit('document_upload_user', $email);
            }
            $this->documents[] = $id = $this->uploadDocument(SampleFiles::png($owner.'-'.$index), 'scan.png', ['receipt', 'invoice', 'bill'][$index % 3]);
            if (0 === $index % 2) {
                self::assertSame(200, $this->send('PUT', '/api/documents/'.$id.'/details', $this->details($index))->getStatusCode());
            }
        }
        foreach (\array_slice($this->documents, -2 * self::DOCUMENTS_WITH_ITEMS, self::DOCUMENTS_WITH_ITEMS * 2, true) as $index => $id) {
            if (0 === $index % 2) {
                self::assertSame(200, $this->send('PUT', '/api/documents/'.$id.'/lines', $this->lines(self::ITEMS_PER_DOCUMENT))->getStatusCode());
            }
        }
    }

    /**
     * Every SELECT, UPDATE and DELETE a request sends is read through an index; the paths the
     * architecture names use their index. INSERTs have no access path to check.
     */
    private function assertQueryPathsUseTheirIndexes(): void
    {
        $withItems = $this->newest(2);
        $key = 'c0ffee00-0000-4000-8000-000000000001';
        self::assertSame(201, $this->upload(SampleFiles::png('replayed'), 'scan.png', $key)->getStatusCode());
        $cursor = $this->json($this->send('GET', '/api/documents?limit=20'))['nextCursor'] ?? null;
        self::assertIsString($cursor);
        $paths = [
            'list' => [fn (): array => $this->queriesOf('/api/documents?limit=20'), ['idx_documents_owner_id']],
            'list, next page' => [fn (): array => $this->queriesOf('/api/documents?limit=20&cursor='.$cursor), ['idx_documents_owner_id']],
            'list of drafts' => [fn (): array => $this->queriesOf('/api/documents?status=details_missing&limit=20'), ['idx_documents_owner_status_id']],
            'summary' => [fn (): array => $this->queriesOf('/api/documents/summary'), ['idx_documents_owner_status_id']],
            'detail with items' => [fn (): array => $this->queriesOf('/api/documents/'.$withItems), ['uniq_document_items_document_position', 'uniq_document_vat_lines_document_position']],
            'lines replaced' => [fn (): array => $this->queriesOf('/api/documents/'.$withItems.'/lines', 'PUT', $this->lines(self::ITEMS_PER_DOCUMENT)), ['uniq_document_items_document_position', 'uniq_document_vat_lines_document_position']],
            'idempotent replay' => [fn (): array => $this->statementsOf(fn (): Response => $this->upload(SampleFiles::png('replayed'), 'scan.png', $key), 200), ['uniq_documents_owner_idempotency']],
            'vendor by tax id' => [fn (): array => $this->queriesOf('/api/vendors', 'POST', ['name' => 'Vendor 0-0', 'taxId' => $this->taxId(0)]), ['uniq_vendors_owner_tax_id']],
            'vendor search' => [fn (): array => $this->queriesOf('/api/vendors?q=Vendor%200-1'), ['idx_vendors_owner_name_key']],
            'categories' => [fn (): array => $this->queriesOf('/api/categories'), ['uniq_categories_owner_scope_name']],
        ];
        $this->report[] = 'Query paths (EXPLAIN):';
        foreach ($paths as $path => [$request, $indexes]) {
            $used = $this->indexesUsed($path, $request());
            foreach ($indexes as $index) {
                self::assertContains($index, $used, $path);
            }
            $this->report[] = \sprintf('  %-20s %s', $path, implode(', ', $used));
        }
    }

    /**
     * @param list<array{sql: string, params: array<int|string, mixed>}> $statements
     *
     * @return list<string> the indexes the statements are read through
     */
    private function indexesUsed(string $path, array $statements): array
    {
        $used = [];
        foreach ($statements as $statement) {
            if (1 !== preg_match('/^\s*(SELECT|UPDATE|DELETE)/i', $statement['sql'])) {
                continue;
            }
            $this->assertNoFullScan($statement);
            $used = [...$used, ...array_filter($this->explain($statement), static fn (?string $index): bool => null !== $index)];
        }
        self::assertNotSame([], $used, $path);

        return array_values(array_unique($used));
    }

    private function assertLatencyBudgets(): void
    {
        $documentId = $this->newest(2);
        $draft = $this->newest(1);
        $cursor = $this->json($this->send('GET', '/api/documents?limit=20'))['nextCursor'] ?? null;
        self::assertIsString($cursor);
        $this->resetUserLimit('document_upload_user', self::OWNER);
        $reads = [
            'GET list' => fn (): Response => $this->send('GET', '/api/documents?limit=20'),
            'GET list, next page' => fn (): Response => $this->send('GET', '/api/documents?limit=20&cursor='.$cursor),
            'GET list of drafts' => fn (): Response => $this->send('GET', '/api/documents?status=details_missing&limit=20'),
            'GET summary' => fn (): Response => $this->send('GET', '/api/documents/summary'),
            'GET detail (200 items)' => fn (): Response => $this->send('GET', '/api/documents/'.$documentId),
            'GET file' => fn (): Response => $this->send('GET', '/api/documents/'.$documentId.'/file'),
            'GET categories' => fn (): Response => $this->send('GET', '/api/categories'),
            'GET vendors search' => fn (): Response => $this->send('GET', '/api/vendors?q=Vendor'),
        ];
        $writes = [
            'POST upload' => fn (): Response => $this->upload(SampleFiles::png(bin2hex(random_bytes(4)))),
            'PATCH document' => fn (): Response => $this->send('PATCH', '/api/documents/'.$draft, ['documentNumber' => 'FV/'.random_int(1, 999)]),
            'PUT details' => fn (): Response => $this->send('PUT', '/api/documents/'.$draft.'/details', $this->details(random_int(0, 99))),
            'PUT lines (200 items)' => fn (): Response => $this->send('PUT', '/api/documents/'.$documentId.'/lines', $this->lines(self::ITEMS_PER_DOCUMENT)),
        ];
        $this->report[] = \sprintf('Latency, %d runs each (ms):', self::RUNS);
        $this->report[] = \sprintf('  %-24s %8s %8s %8s', 'endpoint', 'p50', 'p95', 'budget');
        foreach ($reads as $name => $request) {
            $this->assertWithinBudget($name, $request, self::READ_BUDGET_MS);
        }
        foreach ($writes as $name => $request) {
            $this->assertWithinBudget($name, $request, self::WRITE_BUDGET_MS);
        }
        $this->writeReport();
    }

    /**
     * @param callable(): Response $request
     */
    private function assertWithinBudget(string $name, callable $request, int $budgetMs): void
    {
        $durations = [];
        for ($run = 0; $run < self::RUNS; ++$run) {
            $start = hrtime(true);
            $response = $request();
            $durations[] = (hrtime(true) - $start) / 1e6;
            self::assertLessThan(300, $response->getStatusCode(), $name.': '.$response->getContent());
        }
        sort($durations);
        $p50 = $durations[intdiv(self::RUNS, 2)] ?? self::fail('No median.');
        $p95 = $durations[(int) ceil(0.95 * self::RUNS) - 1] ?? self::fail('No 95th percentile.');
        $this->report[] = \sprintf('  %-24s %8.1f %8.1f %8d', $name, $p50, $p95, $budgetMs);
        self::assertLessThanOrEqual($budgetMs, $p95, $name.' p95');
    }

    private function writeReport(): void
    {
        $counts = $this->connection()->fetchAssociative(
            'SELECT (SELECT COUNT(*) FROM documents) AS documents, (SELECT COUNT(*) FROM document_items) AS items, (SELECT COUNT(*) FROM vendors) AS vendors, (SELECT COUNT(*) FROM categories) AS categories',
        );
        self::assertIsArray($counts);
        $header = \sprintf(
            'Document scale measurement (tests/Integration/Document/ScaleTest.php), %s, %d owners; rows: %s',
            date(\DATE_ATOM),
            self::OWNERS,
            http_build_query($counts, '', ', '),
        );
        $file = getenv('SCALE_REPORT');
        if (!\is_string($file) || '' === $file) {
            $projectDir = static::getContainer()->getParameter('kernel.project_dir');
            self::assertIsString($projectDir);
            $file = $projectDir.'/var/scale-report.txt';
        }
        file_put_contents($file, implode("\n", [$header, ...$this->report])."\n");
    }

    /**
     * Sends a request with the given expected status and returns the data queries it ran.
     *
     * @param callable(): Response $request
     *
     * @return list<array{sql: string, params: array<int|string, mixed>}>
     */
    private function statementsOf(callable $request, int $status): array
    {
        QueryLog::reset();
        $response = $request();
        self::assertSame($status, $response->getStatusCode(), (string) $response->getContent());

        return QueryLog::statements();
    }

    /**
     * @return array<string, string>
     */
    private function details(int $index): array
    {
        return [
            'amount' => \sprintf('%d.%02d', 1 + $index % 500, $index % 100),
            'currency' => 0 === $index % 10 ? 'EUR' : 'PLN',
            'expenseDate' => \sprintf('2026-%02d-%02d', 1 + $index % 11, 1 + $index % 28),
            'vendorId' => $this->pick($this->vendors, $index),
            'categoryId' => $this->pick($this->categories, $index),
        ];
    }

    /**
     * @return array{items: list<array<string, string|null>>, vatLines: list<array<string, string>>}
     */
    private function lines(int $count): array
    {
        $items = [];
        for ($index = 0; $index < $count; ++$index) {
            $items[] = [
                'description' => 'Item '.$index,
                'quantity' => '1',
                'unitPrice' => '1.00',
                'lineTotal' => '1.00',
                'categoryId' => 0 === $index % 3 ? $this->pick($this->categories, $index) : null,
            ];
        }

        return ['items' => $items, 'vatLines' => [['rate' => '23', 'net' => '8.13', 'vat' => '1.87', 'gross' => '10.00']]];
    }

    /**
     * The measured owner's document $fromEnd places from the newest (1 is the newest).
     */
    private function newest(int $fromEnd): string
    {
        return $this->documents[\count($this->documents) - $fromEnd] ?? self::fail('Too few documents.');
    }

    /**
     * One of the ids, chosen round robin by $index.
     *
     * @param list<string> $ids
     */
    private function pick(array $ids, int $index): string
    {
        return $ids[$index % max(1, \count($ids))] ?? self::fail('No ids to choose from.');
    }

    private function ownCategory(string $name): string
    {
        $response = $this->send('POST', '/api/categories', ['name' => $name]);
        self::assertSame(201, $response->getStatusCode(), (string) $response->getContent());
        $id = $this->json($response)['id'] ?? null;
        self::assertIsString($id);

        return $id;
    }

    /**
     * A valid Polish NIP (weighted checksum) generated from a sequence number.
     */
    private function taxId(int $sequence): string
    {
        for ($candidate = 100_000_000 + $sequence * 7;; ++$candidate) {
            $digits = array_map(\intval(...), str_split((string) $candidate));
            $check = array_sum(array_map(static fn (int $digit, int $weight): int => $digit * $weight, $digits, [6, 5, 7, 2, 3, 4, 5, 6, 7])) % 11;
            if (10 !== $check) {
                return $candidate.$check;
            }
        }
    }
}
