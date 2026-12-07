<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Document\Contract\CurrencyTotal;
use App\Document\Contract\ExpenseQuery;
use App\Document\Contract\ExpenseView;
use App\Tests\Integration\Support\QueryLog;
use App\Tests\Integration\Support\SampleFiles;

/**
 * The Contract ExpenseQuery that expense-insights will use: only complete documents are expenses,
 * a top-level category includes its subcategories, items count under their effective category.
 */
final class ExpenseQueryTest extends DocumentTestCase
{
    private ExpenseQuery $expenses;

    private int $annaId;

    /** @var array{fuel: string, transport: string, groceries: string} ids of Anna's expenses, created in this order */
    private array $documents;

    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('bob@example.com');
        $this->completeDetails($this->uploadDocument(SampleFiles::png('bob')), ['amount' => '999.00', 'categoryId' => $this->categoryId('fuel', 'transport')]);

        $this->signInAsNewUser('anna@example.com');
        $this->documents = [
            'fuel' => $this->expense('100.00', 'fuel', [['30.00', $this->categoryId('parking', 'transport')], ['20.00', null]]),
            'transport' => $this->expense('50.00', 'transport', []),
            'groceries' => $this->expense('10.00', 'groceries', [['15.00', $this->categoryId('fuel', 'transport')]]),
        ];
        $this->uploadDocument(SampleFiles::png('draft'));

        $expenses = static::getContainer()->get(ExpenseQuery::class);
        self::assertInstanceOf(ExpenseQuery::class, $expenses);
        $this->expenses = $expenses;
        $annaId = $this->connection()->fetchOne('SELECT id FROM users WHERE email = ?', ['anna@example.com']);
        self::assertIsNumeric($annaId);
        $this->annaId = (int) $annaId;
    }

    public function testOnlyCompleteDocumentsOfTheOwnerAreExpensesNewestFirst(): void
    {
        $first = $this->expenses->page($this->annaId, null, null, 2);
        self::assertIsString($first->nextAfter);
        $second = $this->expenses->page($this->annaId, null, $first->nextAfter, 2);

        self::assertSame(
            [$this->documents['groceries'], $this->documents['transport'], $this->documents['fuel']],
            array_map(static fn (ExpenseView $expense): string => $expense->documentId, [...$first->items, ...$second->items]),
        );
        self::assertNull($second->nextAfter);
        $fuel = $second->items[0] ?? null;
        self::assertInstanceOf(ExpenseView::class, $fuel);
        self::assertSame(['2026-11-30', 'PLN', 10000, 'fuel', 'transport', 'Biedronka'], [$fuel->expenseDate, $fuel->amount->currency, $fuel->amount->amountMinor, $fuel->category->name, $fuel->category->parentName, $fuel->vendor->name]);
    }

    public function testATopLevelCategoryIncludesItsSubcategories(): void
    {
        $transport = $this->categoryId('transport');
        $fuel = $this->categoryId('fuel', 'transport');

        $page = $this->expenses->page($this->annaId, $transport, null, 10);
        self::assertSame([$this->documents['transport'], $this->documents['fuel']], array_map(static fn (ExpenseView $expense): string => $expense->documentId, $page->items));

        self::assertSame([['PLN', 15000]], $this->totals($this->expenses->documentTotals($this->annaId, $transport)));
        self::assertSame([['PLN', 10000]], $this->totals($this->expenses->documentTotals($this->annaId, $fuel)));
    }

    public function testItemsCountUnderTheirEffectiveCategory(): void
    {
        // 30.00 parking + 20.00 without a category (the document's fuel) + 15.00 fuel on a groceries receipt
        self::assertSame([['PLN', 6500]], $this->totals($this->expenses->itemTotals($this->annaId, $this->categoryId('transport'))));
        self::assertSame([['PLN', 3500]], $this->totals($this->expenses->itemTotals($this->annaId, $this->categoryId('fuel', 'transport'))));
    }

    public function testTheRemainderOfATotalIsNeverNegative(): void
    {
        // fuel receipt: 100.00 − 50.00 items; transport receipt: 50.00 without items
        self::assertSame([['PLN', 10000]], $this->totals($this->expenses->remainderTotals($this->annaId, $this->categoryId('transport'))));

        // groceries receipt: 10.00 − 15.00 items counts as 0
        $remainder = $this->expenses->remainderTotals($this->annaId, $this->categoryId('food'));
        self::assertSame(0, array_sum(array_map(static fn (CurrencyTotal $total): int => $total->amountMinor, $remainder)));
    }

    public function testACategoryTheOwnerCannotSeeIsAnEmptyScope(): void
    {
        $unknown = '01937a4e-0000-7000-8000-000000000000';

        self::assertSame([], $this->expenses->page($this->annaId, $unknown, null, 10)->items);
        self::assertSame([], $this->expenses->documentTotals($this->annaId, $unknown));
        self::assertSame([], $this->expenses->itemTotals($this->annaId, $unknown));
    }

    /**
     * NFR-32, NFR-33: the page and the category sums run the same number of queries as the data
     * grows, each served by the index the architecture names and none by a full scan.
     */
    public function testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries(): void
    {
        $transport = $this->categoryId('transport');
        $few = $this->expenseQueries($transport);
        $this->expense('20.00', 'transport', [['5.00', null]]);
        $this->expense('30.00', 'fuel', [['10.00', $this->categoryId('parking', 'transport')]]);

        $queries = $this->expenseQueries($transport);

        self::assertCount(\count($few), $queries);
        self::assertSame(['page' => 1, 'page in a category' => 2, 'documentTotals' => 2, 'itemTotals' => 2, 'remainderTotals' => 2], array_map(\count(...), $queries));
        $byDocument = ['d' => 'idx_documents_owner_status_id'];
        $byCategory = ['d' => 'idx_documents_category_owner_status'];
        $items = ['i' => 'uniq_document_items_document_position'];
        $expected = ['page' => $byDocument, 'page in a category' => $byCategory, 'documentTotals' => $byCategory, 'itemTotals' => $byDocument + $items, 'remainderTotals' => $byCategory + $items];
        foreach ($expected as $method => $indexes) {
            $statements = $queries[$method] ?? [];
            $main = end($statements);
            self::assertIsArray($main);
            self::assertSame($indexes, array_intersect_key($this->explain($main), $indexes), $method);
            foreach ($statements as $statement) {
                $this->assertNoFullScan($statement);
            }
        }
    }

    /**
     * The statements each ExpenseQuery method sends for the owner (the category scope, then the read).
     *
     * @return array<string, list<array{sql: string, params: array<int|string, mixed>}>>
     */
    private function expenseQueries(string $categoryId): array
    {
        $calls = [
            'page' => fn (): mixed => $this->expenses->page($this->annaId, null, null, 10),
            'page in a category' => fn (): mixed => $this->expenses->page($this->annaId, $categoryId, null, 10),
            'documentTotals' => fn (): mixed => $this->expenses->documentTotals($this->annaId, $categoryId),
            'itemTotals' => fn (): mixed => $this->expenses->itemTotals($this->annaId, $categoryId),
            'remainderTotals' => fn (): mixed => $this->expenses->remainderTotals($this->annaId, $categoryId),
        ];
        $queries = [];
        foreach ($calls as $method => $call) {
            QueryLog::reset();
            $call();
            $queries[$method] = QueryLog::statements();
        }

        return $queries;
    }

    /**
     * Uploads and completes a document in PLN with items [lineTotal, categoryId] and returns its id.
     *
     * @param list<array{string, ?string}> $items
     */
    private function expense(string $amount, string $category, array $items): string
    {
        $id = $this->uploadDocument(SampleFiles::png($category));
        $categoryId = 'transport' === $category ? $this->categoryId('transport') : $this->categoryId($category, 'fuel' === $category ? 'transport' : 'food');
        self::assertSame(200, $this->completeDetails($id, ['amount' => $amount, 'categoryId' => $categoryId])->getStatusCode());
        $lines = array_map(static fn (array $item): array => ['description' => 'Item', 'quantity' => '1', 'unitPrice' => $item[0], 'lineTotal' => $item[0], 'categoryId' => $item[1]], $items);
        self::assertSame(200, $this->send('PUT', '/api/documents/'.$id.'/lines', ['items' => $lines, 'vatLines' => []])->getStatusCode());

        return $id;
    }

    /**
     * @param list<CurrencyTotal> $totals
     *
     * @return list<array{string, int}>
     */
    private function totals(array $totals): array
    {
        return array_map(static fn (CurrencyTotal $total): array => [$total->currency, $total->amountMinor], $totals);
    }
}
