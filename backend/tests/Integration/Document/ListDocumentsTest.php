<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;
use Symfony\Component\Uid\Uuid;

/**
 * GET /api/documents and GET /api/documents/summary: keyset pages, newest first, status filter.
 */
final class ListDocumentsTest extends DocumentTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testAnEmptyListHasNoNextPage(): void
    {
        $this->client->request('GET', '/api/documents');

        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertSame(['items' => [], 'nextCursor' => null], $this->json($this->client->getResponse()));
        self::assertSame('no-store, private', $this->client->getResponse()->headers->get('Cache-Control'));
    }

    public function testEveryDocumentIsListedOnceNewestFirst(): void
    {
        $uploaded = [];
        for ($index = 0; $index < 7; ++$index) {
            $uploaded[] = $this->uploadDocument(SampleFiles::png((string) $index));
        }

        $listed = [];
        $pages = 0;
        $uri = '/api/documents?limit=3';
        while (null !== $uri) {
            $this->client->request('GET', $uri);
            $page = $this->json($this->client->getResponse());
            self::assertIsArray($page['items'] ?? null);
            self::assertLessThanOrEqual(3, \count($page['items']));
            $listed = [...$listed, ...array_column($page['items'], 'id')];
            ++$pages;
            $uri = \is_string($page['nextCursor'] ?? null) ? '/api/documents?limit=3&cursor='.$page['nextCursor'] : null;
        }

        self::assertSame(3, $pages);
        self::assertSame(array_reverse($uploaded), $listed);
    }

    public function testASummaryShowsWhatTheListNeeds(): void
    {
        $id = $this->uploadDocument(SampleFiles::jpeg(), 'IMG_1.jpg', 'bill');
        $this->completeDetails($id, ['amount' => '123.4']);

        $this->client->request('GET', '/api/documents');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);
        $summary = $items[0] ?? null;
        self::assertIsArray($summary);

        self::assertSame(['id', 'status', 'kind', 'uploadedAt', 'fileName', 'contentType', 'expenseDate', 'amount', 'currency', 'vendor', 'category'], array_keys($summary));
        self::assertSame([$id, 'complete', 'bill', 'IMG_1.jpg', 'image/jpeg', '2026-11-30', '123.40', 'PLN'], [$summary['id'] ?? null, $summary['status'] ?? null, $summary['kind'] ?? null, $summary['fileName'] ?? null, $summary['contentType'] ?? null, $summary['expenseDate'] ?? null, $summary['amount'] ?? null, $summary['currency'] ?? null]);
        self::assertIsArray($summary['vendor'] ?? null);
        self::assertSame('Biedronka', $summary['vendor']['name'] ?? null);
        self::assertIsArray($summary['category'] ?? null);
        self::assertSame('groceries', $summary['category']['name'] ?? null);
        self::assertIsArray($summary['category']['parent'] ?? null);
        self::assertSame('food', $summary['category']['parent']['name'] ?? null);
    }

    public function testDocumentsThatNeedDetailsCanBeFilteredAndCounted(): void
    {
        $complete = $this->uploadDocument(SampleFiles::png('c'));
        $this->completeDetails($complete);
        $drafts = [$this->uploadDocument(SampleFiles::png('d1')), $this->uploadDocument(SampleFiles::png('d2'))];

        $this->client->request('GET', '/api/documents?status=details_missing&limit=1');
        $first = $this->json($this->client->getResponse());
        self::assertIsString($first['nextCursor'] ?? null);
        $this->client->request('GET', '/api/documents?status=details_missing&limit=1&cursor='.$first['nextCursor']);
        $second = $this->json($this->client->getResponse());
        self::assertIsArray($first['items'] ?? null);
        self::assertIsArray($second['items'] ?? null);
        self::assertSame(array_reverse($drafts), [...array_column($first['items'], 'id'), ...array_column($second['items'], 'id')]);
        self::assertNull($second['nextCursor'] ?? null);

        $this->client->request('GET', '/api/documents?status=complete');
        $completeItems = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($completeItems);
        self::assertSame([$complete], array_column($completeItems, 'id'));

        $this->client->request('GET', '/api/documents/summary');
        self::assertSame(['draftCount' => 2, 'draftCountCapped' => false], $this->json($this->client->getResponse()));
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function invalidParameters(): iterable
    {
        yield 'limit zero' => ['limit=0', 'limit'];
        yield 'limit too large' => ['limit=101', 'limit'];
        yield 'limit not a number' => ['limit=ten', 'limit'];
        yield 'limit as an array' => ['limit[]=1', 'limit'];
        yield 'cursor not decodable' => ['cursor=%25%25%25', 'cursor'];
        yield 'cursor of another filter' => ['status=complete&cursor='.rtrim(strtr(base64_encode('{"v":1,"id":"01937a4e-0000-7000-8000-000000000000","s":1}'), '+/', '-_'), '='), 'cursor'];
        yield 'unknown status' => ['status=paid', 'status'];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidParameters')]
    public function testInvalidParametersAreRefused(string $query, string $field): void
    {
        $this->client->request('GET', '/api/documents?'.$query);

        $this->assertProblem(422, 'validation_failed', $field);
    }

    public function testAStatusUnknownToThisVersionIsListedAsUnknown(): void
    {
        $id = $this->uploadDocument(SampleFiles::png());
        // A later feature (document-ocr) adds statuses as new numbers without a schema change.
        $this->connection()->executeStatement('UPDATE documents SET status = 9 WHERE id = ?', [Uuid::fromString($id)->toBinary()]);

        $this->client->request('GET', '/api/documents');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);
        self::assertIsArray($items[0] ?? null);
        self::assertSame('unknown', $items[0]['status'] ?? null);
        self::assertSame('unknown', $this->document($id)['status'] ?? null);
    }

    public function testAPageCostsTheSameNumberOfQueriesWhateverTheDataAndUsesTheIndexes(): void
    {
        $first = $this->uploadDocument(SampleFiles::png('1'));
        $this->completeDetails($first);
        $few = \count($this->queriesOf('/api/documents'));

        for ($index = 2; $index < 8; ++$index) {
            $this->completeDetails($this->uploadDocument(SampleFiles::png((string) $index)), ['vendorId' => $this->vendorId('Shop '.$index)]);
        }
        $queries = $this->queriesOf('/api/documents');

        self::assertCount($few, $queries);
        $list = $this->listQuery($queries);
        self::assertStringNotContainsStringIgnoringCase('OFFSET', $list['sql']);
        self::assertSame('idx_documents_owner_id', $this->explain($list)['d'] ?? null);

        $filtered = $this->listQuery($this->queriesOf('/api/documents?status=details_missing'));
        self::assertSame('idx_documents_owner_status_id', $this->explain($filtered)['d'] ?? null);

        $this->client->request('GET', '/api/documents?limit=2');
        $cursor = $this->json($this->client->getResponse())['nextCursor'] ?? null;
        self::assertIsString($cursor);
        $nextPage = $this->listQuery($this->queriesOf('/api/documents?limit=2&cursor='.$cursor));
        self::assertSame('idx_documents_owner_id', $this->explain($nextPage)['d'] ?? null);
    }

    public function testTheDraftCountUsesTheStatusIndex(): void
    {
        $this->uploadDocument(SampleFiles::png());

        $queries = $this->queriesOf('/api/documents/summary');
        $count = array_values(array_filter($queries, static fn (array $query): bool => str_contains($query['sql'], 'COUNT(*)')));

        self::assertCount(1, $count);
        self::assertContains('idx_documents_owner_status_id', $this->explain($count[0]));
    }

    public function testListingChangesNothing(): void
    {
        $id = $this->uploadDocument(SampleFiles::png());
        $before = $this->document($id);

        $this->client->request('GET', '/api/documents');
        $this->client->request('GET', '/api/documents/summary');

        self::assertSame($before, $this->document($id));
    }

    /**
     * @param list<array{sql: string, params: array<int|string, mixed>}> $queries
     *
     * @return array{sql: string, params: array<int|string, mixed>}
     */
    private function listQuery(array $queries): array
    {
        foreach ($queries as $query) {
            if (str_contains($query['sql'], 'FROM documents d')) {
                return $query;
            }
        }
        self::fail('The list query was not run.');
    }
}
