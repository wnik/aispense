<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;
use Symfony\Component\HttpFoundation\Response;

/**
 * PUT /api/documents/{id}/lines: line items and the VAT breakdown, replaced as a whole.
 */
final class DocumentLinesTest extends DocumentTestCase
{
    private string $documentId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
        $this->documentId = $this->uploadDocument(SampleFiles::png());
    }

    public function testLinesNeedTheDocumentCurrencyFirst(): void
    {
        $this->putLines([$this->item()]);

        $this->assertProblem(409, 'document_currency_missing');
        self::assertSame([], $this->document($this->documentId)['items'] ?? null);
    }

    public function testItemsAndVatLinesAreStoredAsPrinted(): void
    {
        $this->completeDetails($this->documentId, ['amount' => '20.00']);
        $fuel = $this->categoryId('fuel', 'transport');

        $response = $this->putLines(
            [
                $this->item(['description' => 'Mleko 2%', 'quantity' => '2', 'unit' => 'pcs', 'unitPrice' => '3.49', 'discount' => '0.50', 'lineTotal' => '6.48', 'vatRate' => '5']),
                $this->item(['description' => 'Benzyna', 'quantity' => '1.234', 'unit' => 'l', 'unitPrice' => '6.50', 'lineTotal' => '8.02', 'vatRate' => '23', 'categoryId' => $fuel]),
            ],
            [['rate' => '23', 'net' => '6.52', 'vat' => '1.50', 'gross' => '8.02'], ['rate' => 'zw', 'net' => '0.00', 'vat' => '0.00', 'gross' => '0.00']],
        );

        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        $document = $this->document($this->documentId);
        self::assertSame($this->json($response), $document);
        $items = $document['items'] ?? null;
        self::assertIsArray($items);
        self::assertCount(2, $items);
        self::assertIsArray($items[0] ?? null);
        self::assertSame([1, 'Mleko 2%', '2', 'pcs', '3.49', '0.50', '6.48', '5', null], [$items[0]['position'] ?? null, $items[0]['description'] ?? null, $items[0]['quantity'] ?? null, $items[0]['unit'] ?? null, $items[0]['unitPrice'] ?? null, $items[0]['discount'] ?? null, $items[0]['lineTotal'] ?? null, $items[0]['vatRate'] ?? null, $items[0]['category'] ?? null]);
        self::assertIsArray($items[1] ?? null);
        self::assertSame('1.234', $items[1]['quantity'] ?? null);
        self::assertIsArray($items[1]['category'] ?? null);
        self::assertSame($fuel, $items[1]['category']['id'] ?? null);
        self::assertSame([['rate' => '23', 'net' => '6.52', 'vat' => '1.50', 'gross' => '8.02'], ['rate' => 'zw', 'net' => '0.00', 'vat' => '0.00', 'gross' => '0.00']], $document['vatLines'] ?? null);
        self::assertSame('20.00', $document['amount'] ?? null, 'The document total stays authoritative.');
    }

    public function testReplacingTheLinesReordersAndRemovesItems(): void
    {
        $this->completeDetails($this->documentId);
        $this->putLines([$this->item(['description' => 'A']), $this->item(['description' => 'B'])]);

        $this->putLines([$this->item(['description' => 'B'])]);

        $items = $this->document($this->documentId)['items'] ?? null;
        self::assertIsArray($items);
        self::assertSame(['B'], array_column($items, 'description'));

        $this->putLines([]);
        self::assertSame([], $this->document($this->documentId)['items'] ?? null);
    }

    public function testTheBoundIsQuantityTimesUnitPriceRoundedHalfUp(): void
    {
        $this->completeDetails($this->documentId);

        // 0.333 × 3.00 = 0.999, rounded to 1.00
        $response = $this->putLines([$this->item(['quantity' => '0.333', 'unitPrice' => '3.00', 'discount' => '1.00', 'lineTotal' => '0.00'])]);
        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());

        $this->putLines([$this->item(['quantity' => '0.333', 'unitPrice' => '3.00', 'lineTotal' => '1.01'])]);
        $this->assertProblem(422, 'validation_failed', 'items[0].lineTotal');

        $this->putLines([$this->item(['quantity' => '0.001', 'unitPrice' => '1.00', 'discount' => '0.01', 'lineTotal' => '0.00'])]);
        $this->assertProblem(422, 'validation_failed', 'items[0].discount');
    }

    /**
     * @return iterable<string, array{array<string, string|null>, string}>
     */
    public static function invalidItems(): iterable
    {
        yield 'zero quantity' => [['quantity' => '0'], 'items[0].quantity'];
        yield 'four quantity digits' => [['quantity' => '1.2345'], 'items[0].quantity'];
        yield 'empty description' => [['description' => ''], 'items[0].description'];
        yield 'too long description' => [['description' => str_repeat('a', 201)], 'items[0].description'];
        yield 'unknown unit' => [['unit' => 'kilo'], 'items[0].unit'];
        yield 'unknown VAT rate' => [['vatRate' => '22'], 'items[0].vatRate'];
        yield 'three price digits in PLN' => [['unitPrice' => '1.001'], 'items[0].unitPrice'];
        yield 'negative discount' => [['discount' => '-1.00'], 'items[0].discount'];
        yield 'discount above the product' => [['discount' => '10.01'], 'items[0].discount'];
        yield 'line total above the product' => [['lineTotal' => '10.01'], 'items[0].lineTotal'];
        yield 'malformed category id' => [['categoryId' => 'groceries'], 'items[0].categoryId'];
        yield 'missing line total' => [['lineTotal' => null], 'items[0].lineTotal'];
    }

    /**
     * @param array<string, string|null> $override
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalidItems')]
    public function testInvalidItemsAreRefused(array $override, string $field): void
    {
        $this->completeDetails($this->documentId);

        $this->putLines([$this->item(['description' => 'valid']), $this->item($override)]);

        $this->assertProblem(422, 'validation_failed', str_replace('items[0]', 'items[1]', $field));
        self::assertSame([], $this->document($this->documentId)['items'] ?? null, 'Nothing is stored when one line is invalid.');
    }

    public function testInvalidVatLinesAreRefused(): void
    {
        $this->completeDetails($this->documentId);

        $this->putLines([], [['rate' => '23', 'net' => '1.00', 'vat' => '0.23', 'gross' => '1.23'], ['rate' => '23', 'net' => '1.00', 'vat' => '0.23', 'gross' => '1.23']]);
        $this->assertProblem(422, 'validation_failed', 'vatLines[1].rate');

        $this->putLines([], [['rate' => '7', 'net' => '1.00', 'vat' => '0.07', 'gross' => '1.07']]);
        $this->assertProblem(422, 'validation_failed', 'vatLines[0].rate');
    }

    public function testTheNumberOfLinesIsBounded(): void
    {
        $this->completeDetails($this->documentId);

        $this->putLines(array_fill(0, 201, $this->item()));
        $this->assertProblem(422, 'validation_failed', 'items');

        $rates = ['23', '8', '5', '0', 'zw', 'np', '23', '8', '5', '0', 'zw'];
        $this->putLines([], array_map(static fn (string $rate): array => ['rate' => $rate, 'net' => '1.00', 'vat' => '0.00', 'gross' => '1.00'], $rates));
        $this->assertProblem(422, 'validation_failed', 'vatLines');
    }

    public function testExactly200ItemsAreAccepted(): void
    {
        $this->completeDetails($this->documentId);

        $response = $this->putLines(array_fill(0, 200, $this->item()));

        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        self::assertIsArray($this->json($response)['items'] ?? null);
        self::assertCount(200, $this->json($response)['items']);
    }

    /**
     * NFR-32: writing and reading 100 items runs exactly the statements of 5 items (one DELETE and
     * one multi-row INSERT per table; one read per table), and items and VAT lines are
     * read by document_id through their (document_id, position) index.
     */
    public function testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems(): void
    {
        $this->completeDetails($this->documentId);
        $vatLines = [['rate' => '23', 'net' => '8.13', 'vat' => '1.87', 'gross' => '10.00']];
        $uri = '/api/documents/'.$this->documentId;

        $fewWrites = $this->queriesOf($uri.'/lines', 'PUT', ['items' => array_fill(0, 5, $this->item()), 'vatLines' => $vatLines]);
        $fewReads = $this->queriesOf($uri);
        $manyWrites = $this->queriesOf($uri.'/lines', 'PUT', ['items' => array_fill(0, 100, $this->item()), 'vatLines' => $vatLines]);
        $manyReads = $this->queriesOf($uri);

        self::assertCount(\count($fewWrites), $manyWrites);
        self::assertCount(\count($fewReads), $manyReads);
        self::assertIsArray($this->json($this->client->getResponse())['items'] ?? null);
        self::assertCount(100, $this->json($this->client->getResponse())['items']);
        // Only the reads: every row of these tables belongs to the one document here, so the optimizer
        // rightly scans for the DELETEs; their plans are checked over many documents in ScaleTest.
        $lineReads = array_values(array_filter(
            [...$manyReads, ...$manyWrites],
            static fn (array $query): bool => str_starts_with($query['sql'], 'SELECT') && str_contains($query['sql'], 'FROM document_'),
        ));
        self::assertCount(4, $lineReads, 'Items and VAT lines: one read each per answered detail (PUT and GET).');
        foreach ($lineReads as $statement) {
            $this->assertNoFullScan($statement);
            self::assertContains($this->lineIndexOf($statement['sql']), $this->explain($statement));
        }
    }

    public function testAnItemCategoryOfAnotherUserIsNotFound(): void
    {
        $this->completeDetails($this->documentId);
        $this->signInAsNewUser('bob@example.com');
        $bobsCategory = $this->json($this->send('POST', '/api/categories', ['name' => 'Bob only']))['id'] ?? null;
        self::assertIsString($bobsCategory);
        $this->signIn('anna@example.com');

        $this->putLines([$this->item(['categoryId' => $bobsCategory])]);

        $this->assertProblem(404, 'not_found');
    }

    /**
     * @param array<string, string|null> $override
     *
     * @return array<string, string|null>
     */
    private function item(array $override = []): array
    {
        return $override + ['description' => 'Chleb', 'quantity' => '1', 'unitPrice' => '10.00', 'lineTotal' => '10.00'];
    }

    /**
     * @param list<array<string, string|null>> $items
     * @param list<array<string, string>>      $vatLines
     */
    private function putLines(array $items, array $vatLines = []): Response
    {
        return $this->send('PUT', '/api/documents/'.$this->documentId.'/lines', ['items' => $items, 'vatLines' => $vatLines]);
    }

    private function lineIndexOf(string $sql): string
    {
        return str_contains($sql, 'document_items') ? 'uniq_document_items_document_position' : 'uniq_document_vat_lines_document_position';
    }
}
