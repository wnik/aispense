<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;

/**
 * NFR-10: no GET endpoint changes state. Every read runs only SELECTs (the rate-limiter state in
 * cache_items is the one allowed write), and the data the API returns is the same afterwards.
 */
final class ReadsChangeNothingTest extends DocumentTestCase
{
    public function testEveryReadLeavesTheDataUnchanged(): void
    {
        $this->signInAsNewUser('anna@example.com');
        $documentId = $this->uploadDocument(SampleFiles::png());
        $this->uploadDocument(SampleFiles::pdf(), 'invoice.pdf', 'invoice');
        self::assertSame(200, $this->completeDetails($documentId)->getStatusCode());
        $this->send('PUT', '/api/documents/'.$documentId.'/lines', ['items' => [
            ['description' => 'Chleb', 'quantity' => '1', 'unitPrice' => '12.50', 'lineTotal' => '12.50'],
        ]]);
        self::assertSame(201, $this->send('POST', '/api/categories', ['name' => 'Anna only'])->getStatusCode());
        $before = $this->observableState($documentId);

        foreach ($this->reads($documentId) as $uri) {
            foreach ($this->queriesOf($uri) as $statement) {
                self::assertTrue(
                    str_starts_with(ltrim($statement['sql']), 'SELECT') || str_contains($statement['sql'], 'cache_items'),
                    \sprintf('GET %s wrote: %s', $uri, $statement['sql']),
                );
            }
        }

        self::assertSame($before, $this->observableState($documentId));
    }

    /**
     * @return list<string>
     */
    private function reads(string $documentId): array
    {
        return [
            '/api/documents/'.$documentId,
            '/api/documents/'.$documentId.'/file',
            '/api/documents/summary',
            '/api/documents',
            '/api/documents?status=details_missing',
            '/api/categories',
            '/api/vendors',
            '/api/vendors?q=Bied',
            '/api/currencies',
        ];
    }

    /**
     * What a client can see of the user's data: the document detail, the list and the summary.
     *
     * @return list<array<mixed>>
     */
    private function observableState(string $documentId): array
    {
        $state = [$this->document($documentId)];
        foreach (['/api/documents', '/api/documents/summary', '/api/categories', '/api/vendors'] as $uri) {
            $this->client->request('GET', $uri);
            $state[] = $this->json($this->client->getResponse());
        }

        return $state;
    }
}
