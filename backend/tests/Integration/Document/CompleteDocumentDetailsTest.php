<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;
use DateTimeImmutable;
use DateTimeZone;

/**
 * PUT /api/documents/{id}/details: a draft becomes complete once the five required details are valid.
 */
final class CompleteDocumentDetailsTest extends DocumentTestCase
{
    private string $documentId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
        $this->documentId = $this->uploadDocument(SampleFiles::png());
    }

    public function testValidDetailsCompleteTheDocument(): void
    {
        $vendorId = $this->vendorId('Biedronka');
        $categoryId = $this->categoryId('fuel', 'transport');

        $response = $this->completeDetails($this->documentId, ['amount' => '12.5', 'vendorId' => $vendorId, 'categoryId' => $categoryId]);

        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        $document = $this->json($response);
        self::assertSame('complete', $document['status'] ?? null);
        self::assertSame('12.50', $document['amount'] ?? null);
        self::assertSame('PLN', $document['currency'] ?? null);
        self::assertSame('2026-11-30', $document['expenseDate'] ?? null);
        self::assertSame(['id' => $vendorId, 'name' => 'Biedronka', 'taxId' => null, 'address' => null], $document['vendor'] ?? null);
        $category = $document['category'] ?? null;
        self::assertIsArray($category);
        self::assertSame($categoryId, $category['id'] ?? null);
        $parent = $category['parent'] ?? null;
        self::assertIsArray($parent);
        self::assertSame('transport', $parent['name'] ?? null);
        self::assertSame($document, $this->document($this->documentId));
    }

    public function testTheCurrencyDefaultsToPln(): void
    {
        $response = $this->completeDetails($this->documentId, ['currency' => null]);

        self::assertSame('PLN', $this->json($response)['currency'] ?? null);
    }

    public function testTheAmountFollowsTheMinorDigitsOfTheCurrency(): void
    {
        self::assertSame('1235', $this->json($this->completeDetails($this->documentId, ['amount' => '1235', 'currency' => 'JPY']))['amount'] ?? null);
        self::assertSame('1.234', $this->json($this->completeDetails($this->documentId, ['amount' => '1.234', 'currency' => 'KWD']))['amount'] ?? null);

        $this->completeDetails($this->documentId, ['amount' => '100.5', 'currency' => 'JPY']);
        $this->assertProblem(422, 'validation_failed', 'amount');
        $this->completeDetails($this->documentId, ['amount' => '1.234', 'currency' => 'PLN']);
        $this->assertProblem(422, 'validation_failed', 'amount');
    }

    /**
     * @return iterable<string, array{array<string, string|null>, string}>
     */
    public static function invalidDetails(): iterable
    {
        yield 'zero amount' => [['amount' => '0.00'], 'amount'];
        yield 'negative amount' => [['amount' => '-1.00'], 'amount'];
        yield 'amount as a float notation' => [['amount' => '1e3'], 'amount'];
        yield 'missing amount' => [['amount' => null], 'amount'];
        yield 'unknown currency' => [['currency' => 'XYZ'], 'currency'];
        yield 'lower-case currency' => [['currency' => 'pln'], 'currency'];
        yield 'not a date' => [['expenseDate' => '30.11.2026'], 'expenseDate'];
        yield 'impossible date' => [['expenseDate' => '2026-02-30'], 'expenseDate'];
        yield 'missing vendor' => [['vendorId' => null], 'vendorId'];
        yield 'missing category' => [['categoryId' => null], 'categoryId'];
    }

    /**
     * @param array<string, string|null> $details
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalidDetails')]
    public function testInvalidDetailsAreRefusedAndTheDocumentStaysADraft(array $details, string $field): void
    {
        $this->completeDetails($this->documentId, $details);

        $this->assertProblem(422, 'validation_failed', $field);
        self::assertSame('details_missing', $this->document($this->documentId)['status'] ?? null);
        self::assertNull($this->document($this->documentId)['amount'] ?? null);
    }

    public function testTheExpenseDateIsNotInTheFutureOfTheBusinessTimeZone(): void
    {
        $today = new DateTimeImmutable('now', new DateTimeZone('Europe/Warsaw'));

        $this->completeDetails($this->documentId, ['expenseDate' => $today->modify('+1 day')->format('Y-m-d')]);
        $this->assertProblem(422, 'validation_failed', 'expenseDate');

        $response = $this->completeDetails($this->documentId, ['expenseDate' => $today->format('Y-m-d')]);
        self::assertSame(200, $response->getStatusCode());
    }

    public function testAllViolationsAreReportedAtOnce(): void
    {
        $this->send('PUT', '/api/documents/'.$this->documentId.'/details', ['amount' => '0', 'currency' => 'PLN', 'expenseDate' => 'x']);

        $body = $this->assertProblem(422, 'validation_failed', 'amount');
        self::assertIsArray($body['violations'] ?? null);
        $fields = array_column($body['violations'], 'field');
        foreach (['expenseDate', 'vendorId', 'categoryId'] as $field) {
            self::assertContains($field, $fields);
        }
    }

    public function testAFutureDateIsReportedTogetherWithTheOtherViolations(): void
    {
        $this->send('PUT', '/api/documents/'.$this->documentId.'/details', ['amount' => '0', 'expenseDate' => '2999-01-01']);

        $body = $this->assertProblem(422, 'validation_failed', 'amount');
        self::assertIsArray($body['violations'] ?? null);
        self::assertSame(['amount', 'expenseDate', 'vendorId', 'categoryId'], array_column($body['violations'], 'field'));
    }

    public function testAStatusSentByTheClientIsIgnored(): void
    {
        $this->send('PATCH', '/api/documents/'.$this->documentId, ['status' => 'complete']);

        self::assertSame('details_missing', $this->document($this->documentId)['status'] ?? null);
    }

    public function testAnUnknownVendorOrCategoryIsNotFound(): void
    {
        $unknown = '01937a4e-0000-7000-8000-000000000000';

        $this->completeDetails($this->documentId, ['vendorId' => $unknown]);
        $this->assertProblem(404, 'not_found');
        $this->completeDetails($this->documentId, ['categoryId' => $unknown]);
        $this->assertProblem(404, 'not_found');
    }

    public function testCompletingAgainChangesTheDetails(): void
    {
        $this->completeDetails($this->documentId);

        $response = $this->completeDetails($this->documentId, ['amount' => '99.99']);

        self::assertSame('99.99', $this->json($response)['amount'] ?? null);
        self::assertSame('complete', $this->json($response)['status'] ?? null);
    }
}
