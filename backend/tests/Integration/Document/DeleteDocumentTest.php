<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;

/**
 * DELETE /api/documents/{id}: the document, its lines and its stored file are removed.
 */
final class DeleteDocumentTest extends DocumentTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testADocumentIsDeletedWithItsLinesAndFile(): void
    {
        $id = $this->uploadDocument(SampleFiles::png());
        $this->completeDetails($id);
        $this->send('PUT', '/api/documents/'.$id.'/lines', [
            'items' => [['description' => 'Chleb', 'quantity' => '1', 'unitPrice' => '5.00', 'lineTotal' => '5.00']],
            'vatLines' => [['rate' => '5', 'net' => '4.76', 'vat' => '0.24', 'gross' => '5.00']],
        ]);
        $files = glob($this->documentsDir().'/*/*/'.$id.'.png');
        self::assertIsArray($files);
        self::assertCount(1, $files);

        $response = $this->send('DELETE', '/api/documents/'.$id);

        self::assertSame(204, $response->getStatusCode());
        self::assertSame('', $response->getContent());
        self::assertFileDoesNotExist($files[0]);
        $this->client->request('GET', '/api/documents/'.$id);
        $this->assertProblem(404, 'not_found');
        $this->client->request('GET', '/api/documents');
        self::assertSame([], $this->json($this->client->getResponse())['items'] ?? null);
        foreach (['document_items', 'document_vat_lines'] as $table) {
            $count = $this->connection()->fetchOne('SELECT COUNT(*) FROM '.$table);
            self::assertIsNumeric($count);
            self::assertSame(0, (int) $count, $table);
        }
    }

    public function testDeletingAgainIsNotFound(): void
    {
        $id = $this->uploadDocument(SampleFiles::png());
        $this->send('DELETE', '/api/documents/'.$id);

        $this->send('DELETE', '/api/documents/'.$id);

        $this->assertProblem(404, 'not_found');
    }

    public function testOtherDocumentsStay(): void
    {
        $kept = $this->uploadDocument(SampleFiles::png('kept'));
        $deleted = $this->uploadDocument(SampleFiles::png('deleted'));

        $this->send('DELETE', '/api/documents/'.$deleted);

        self::assertSame($kept, $this->document($kept)['id'] ?? null);
        $this->client->request('GET', '/api/documents/'.$kept.'/file');
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
    }
}
