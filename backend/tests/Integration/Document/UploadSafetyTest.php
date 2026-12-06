<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\RecordingLogger;
use App\Tests\Integration\Support\SampleFiles;

/**
 * Uploads are rate limited per user, a storage failure leaves no document behind, and the logs
 * of the document endpoints carry ids only, no personal data.
 */
final class UploadSafetyTest extends DocumentTestCase
{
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

    public function testTheLogsHoldIdsButNoPersonalData(): void
    {
        $id = $this->uploadDocument(SampleFiles::png(), 'Jan Kowalski PESEL 85010112345.png');
        $this->send('PATCH', '/api/documents/'.$id, ['buyer' => ['name' => 'Jan Kowalski', 'taxId' => '5261040828']]);
        $logged = $this->loggedInfo();
        self::assertStringContainsString('document.updated', $logged);
        self::assertStringContainsString($id, $logged);

        $this->completeDetails($id);
        $logged .= $this->loggedInfo();

        foreach (['Kowalski', '85010112345', '5261040828', 'anna@example.com', self::PASSWORD] as $personal) {
            self::assertStringNotContainsString($personal, $logged);
        }
    }

    private function loggedInfo(): string
    {
        $logger = static::getContainer()->get('logger');
        self::assertInstanceOf(RecordingLogger::class, $logger);

        return json_encode($logger->records('info'), \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE);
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
