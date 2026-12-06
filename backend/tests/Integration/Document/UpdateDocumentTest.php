<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;

/**
 * PATCH /api/documents/{id}: the kind and the optional data groups, as a JSON merge-patch.
 */
final class UpdateDocumentTest extends DocumentTestCase
{
    private string $documentId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
        $this->documentId = $this->uploadDocument(SampleFiles::pdf('invoice'), 'fv.pdf', 'invoice');
    }

    public function testTheKindCanBeChanged(): void
    {
        $response = $this->send('PATCH', '/api/documents/'.$this->documentId, ['kind' => 'bill']);

        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        self::assertSame('bill', $this->json($response)['kind'] ?? null);
        self::assertSame('bill', $this->document($this->documentId)['kind'] ?? null);
    }

    public function testEveryOptionalGroupRoundTrips(): void
    {
        $address = ['street' => 'ul. Prosta 1', 'postalCode' => '00-950', 'city' => 'Warszawa', 'country' => 'PL'];
        $extras = [
            'documentNumber' => 'FV/2026/12/0123',
            'issueDate' => '2026-11-30',
            'saleDate' => '2026-11-29',
            'dueDate' => '2026-12-14',
            'billingPeriod' => ['from' => '2026-11-01', 'to' => '2026-11-30'],
            'paymentMethod' => 'transfer',
            'placeOfPurchase' => $address,
            'buyer' => ['name' => 'Anna Kowalska', 'taxId' => '5261040828', 'address' => $address],
        ];

        $response = $this->send('PATCH', '/api/documents/'.$this->documentId, $extras);

        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        $document = $this->document($this->documentId);
        foreach ($extras as $field => $value) {
            self::assertSame($value, $document[$field] ?? null, $field);
        }
        self::assertSame('details_missing', $document['status'] ?? null, 'Optional data never completes a document.');
    }

    public function testNullClearsAFieldAndAbsentFieldsStay(): void
    {
        $this->send('PATCH', '/api/documents/'.$this->documentId, ['documentNumber' => 'A-1', 'paymentMethod' => 'card', 'buyer' => ['name' => 'Anna']]);

        $this->send('PATCH', '/api/documents/'.$this->documentId, ['documentNumber' => null, 'buyer' => null]);

        $document = $this->document($this->documentId);
        self::assertNull($document['documentNumber'] ?? null);
        self::assertNull($document['buyer'] ?? null);
        self::assertSame('card', $document['paymentMethod'] ?? null);
    }

    public function testANestedObjectReplacesTheWholeGroup(): void
    {
        $this->send('PATCH', '/api/documents/'.$this->documentId, ['placeOfPurchase' => ['street' => 'ul. Prosta 1', 'city' => 'Warszawa']]);

        $this->send('PATCH', '/api/documents/'.$this->documentId, ['placeOfPurchase' => ['city' => 'Kraków']]);

        self::assertSame(['street' => null, 'postalCode' => null, 'city' => 'Kraków', 'country' => null], $this->document($this->documentId)['placeOfPurchase'] ?? null);
    }

    public function testTheBuyerTaxIdIsNormalisedAndChecked(): void
    {
        $response = $this->send('PATCH', '/api/documents/'.$this->documentId, ['buyer' => ['name' => 'Firma', 'taxId' => 'PL 526-104-08-28']]);
        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());
        $buyer = $this->json($response)['buyer'] ?? null;
        self::assertIsArray($buyer);
        self::assertSame('5261040828', $buyer['taxId'] ?? null);

        $this->send('PATCH', '/api/documents/'.$this->documentId, ['buyer' => ['name' => 'Firma', 'taxId' => '5261040829']]);
        $this->assertProblem(422, 'validation_failed', 'buyer.taxId');
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function invalidChanges(): iterable
    {
        yield 'unknown kind' => [['kind' => 'ticket'], 'kind'];
        yield 'too long number' => [['documentNumber' => str_repeat('1', 65)], 'documentNumber'];
        yield 'not a date' => [['issueDate' => '30.11.2026'], 'issueDate'];
        yield 'due before issue' => [['issueDate' => '2026-11-30', 'dueDate' => '2026-11-01'], 'dueDate'];
        yield 'period ends before it starts' => [['billingPeriod' => ['from' => '2026-11-30', 'to' => '2026-11-01']], 'billingPeriod.to'];
        yield 'unknown payment method' => [['paymentMethod' => 'bitcoin'], 'paymentMethod'];
        yield 'country not as a two-letter code' => [['placeOfPurchase' => ['country' => 'Poland']], 'placeOfPurchase.country'];
        yield 'number instead of text' => [['documentNumber' => 12], 'documentNumber'];
    }

    /**
     * @param array<string, mixed> $changes
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalidChanges')]
    public function testInvalidChangesAreRefusedAndNothingChanges(array $changes, string $field): void
    {
        $this->send('PATCH', '/api/documents/'.$this->documentId, $changes + ['paymentMethod' => 'card']);

        $this->assertProblem(422, 'validation_failed', $field);
        self::assertNull($this->document($this->documentId)['paymentMethod'] ?? null);
    }

    public function testABodyThatIsNotAJsonObjectIsRefused(): void
    {
        $this->client->request('PATCH', '/api/documents/'.$this->documentId, [], [], ['CONTENT_TYPE' => 'application/json'], '[1, 2');

        $this->assertProblem(422, 'validation_failed');
    }

    public function testABodyLargerThanTheLimitIsRefused(): void
    {
        $this->send('PATCH', '/api/documents/'.$this->documentId, ['documentNumber' => str_repeat('x', 300 * 1024)]);

        $this->assertProblem(413, 'payload_too_large');
    }
}
