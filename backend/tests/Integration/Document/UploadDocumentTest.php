<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\ApiTestCase;
use App\Tests\Integration\Support\SampleFiles;
use Symfony\Component\Uid\Uuid;

/**
 * POST /api/documents: a file becomes a draft document; type by content, size limit, retries.
 */
final class UploadDocumentTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testAnUploadedFileBecomesADraftAndIsStoredByteForByte(): void
    {
        $content = SampleFiles::pdf('anna');
        $response = $this->upload($content, 'Faktura 12.pdf', null, ['kind' => 'invoice', 'amount' => '12.00', 'status' => 'complete']);

        self::assertSame(201, $response->getStatusCode(), (string) $response->getContent());
        $document = $this->json($response);
        self::assertIsString($document['id'] ?? null);
        self::assertTrue(Uuid::isValid($document['id']));
        self::assertSame('/api/documents/'.$document['id'], $response->headers->get('Location'));
        self::assertSame('details_missing', $document['status'] ?? null);
        self::assertSame('invoice', $document['kind'] ?? null);
        self::assertSame('Faktura 12.pdf', $document['fileName'] ?? null);
        self::assertSame('application/pdf', $document['contentType'] ?? null);
        self::assertSame(\strlen($content), $document['sizeBytes'] ?? null);
        self::assertNull($document['amount'] ?? null, 'Details sent with the upload are ignored.');
        self::assertSame([], $document['items'] ?? null);

        $stored = glob($this->documentsDir().'/*/*/'.$document['id'].'.pdf');
        self::assertIsArray($stored);
        self::assertCount(1, $stored);
        self::assertSame($content, file_get_contents($stored[0]));
    }

    /**
     * nginx serves the files from a read-only mount as another user than PHP-FPM, whose umask
     * (027 here, as in production) must not narrow the folder and file modes.
     */
    public function testStoredFilesAndTheirFoldersAreReadableByTheWebServer(): void
    {
        $previousUmask = umask(0o027);
        try {
            $id = $this->uploadDocument(SampleFiles::png());
        } finally {
            umask($previousUmask);
        }

        $stored = glob($this->documentsDir().'/*/*/'.$id.'.png');
        self::assertIsArray($stored);
        self::assertCount(1, $stored);
        $month = \dirname($stored[0]);
        self::assertSame(
            ['file' => '644', 'month' => '755', 'year' => '755'],
            ['file' => $this->mode($stored[0]), 'month' => $this->mode($month), 'year' => $this->mode(\dirname($month))],
        );
    }

    public function testTheKindDefaultsToReceipt(): void
    {
        $response = $this->upload(SampleFiles::jpeg(), 'photo.jpg');

        self::assertSame(201, $response->getStatusCode());
        self::assertSame('receipt', $this->json($response)['kind'] ?? null);
        self::assertSame('image/jpeg', $this->json($response)['contentType'] ?? null);
    }

    public function testTheTypeIsDecidedByTheContentNotTheName(): void
    {
        $this->upload('just some text, not a PDF', 'invoice.pdf');
        $this->assertProblem(415, 'unsupported_media_type');

        $response = $this->upload(SampleFiles::png(), 'notes.txt');
        self::assertSame(201, $response->getStatusCode());
        self::assertSame('image/png', $this->json($response)['contentType'] ?? null);
    }

    public function testAFileOfExactlyTenMegabytesIsAcceptedAndOneByteMoreIsNot(): void
    {
        $limit = 10 * 1024 * 1024;
        $tooLarge = SampleFiles::png(str_repeat('x', $limit + 1 - \strlen(SampleFiles::png())));

        $this->upload($tooLarge, 'big.png');
        $this->assertProblem(413, 'file_too_large');
        self::assertSame(0, $this->documentCount());
        self::assertDirectoryDoesNotExist($this->documentsDir().'/'.date('Y/m'), 'A refused file leaves nothing behind.');

        unset($tooLarge);
        $atLimit = SampleFiles::uploaded(SampleFiles::png(str_repeat('x', $limit - \strlen(SampleFiles::png()))), 'limit.png');
        $before = memory_get_usage();
        memory_reset_peak_usage();
        $this->client->request('POST', '/api/documents', [], ['file' => $atLimit], ['HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122()]);
        $peakIncrease = memory_get_peak_usage() - $before;

        $response = $this->client->getResponse();
        self::assertSame(201, $response->getStatusCode());
        self::assertSame($limit, $this->json($response)['sizeBytes'] ?? null);
        self::assertLessThan($limit / 2, $peakIncrease, 'The upload is streamed, never held in memory whole.');
    }

    public function testAnEmptyFileIsRefused(): void
    {
        $this->upload('', 'empty.png');

        $this->assertProblem(422, 'validation_failed', 'file');
    }

    public function testTheFileAndTheIdempotencyKeyAreRequiredAndTheKindMustBeKnown(): void
    {
        $this->client->request('POST', '/api/documents', ['kind' => 'receipt'], [], ['HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122()]);
        $this->assertProblem(422, 'validation_failed', 'file');

        $this->client->request('POST', '/api/documents', [], ['file' => SampleFiles::uploaded(SampleFiles::png(), 'a.png')]);
        $this->assertProblem(422, 'validation_failed', 'Idempotency-Key');

        $this->upload(SampleFiles::png(), 'a.png', 'not-a-uuid');
        $this->assertProblem(422, 'validation_failed', 'Idempotency-Key');

        $this->upload(SampleFiles::png(), 'a.png', null, ['kind' => 'ticket']);
        $this->assertProblem(422, 'validation_failed', 'kind');
        self::assertSame(0, $this->documentCount());
    }

    public function testARetryWithTheSameKeyAndFileReturnsTheSameDocument(): void
    {
        $key = Uuid::v4()->toRfc4122();
        $first = $this->upload(SampleFiles::png('retry'), 'a.png', $key);
        $retry = $this->upload(SampleFiles::png('retry'), 'a.png', $key);

        self::assertSame(201, $first->getStatusCode());
        self::assertSame(200, $retry->getStatusCode());
        self::assertSame('true', $retry->headers->get('Idempotent-Replayed'));
        self::assertSame($this->json($first)['id'] ?? null, $this->json($retry)['id'] ?? null);
        self::assertSame(1, $this->documentCount());
        self::assertCount(1, $this->storedFiles());
    }

    public function testTheSameKeyWithAnotherFileIsAConflict(): void
    {
        $key = Uuid::v4()->toRfc4122();
        $this->upload(SampleFiles::png('first'), 'a.png', $key);

        $this->upload(SampleFiles::png('second'), 'a.png', $key);

        $this->assertProblem(409, 'idempotency_key_conflict');
        self::assertSame(1, $this->documentCount());
    }

    public function testTheSameFileWithANewKeyIsANewDocument(): void
    {
        $this->upload(SampleFiles::png('same'), 'a.png');
        $this->upload(SampleFiles::png('same'), 'a.png');

        self::assertSame(2, $this->documentCount());
    }

    public function testIdempotencyKeysOfDifferentUsersAreIndependent(): void
    {
        $key = Uuid::v4()->toRfc4122();
        $annas = $this->json($this->upload(SampleFiles::png('a'), 'a.png', $key))['id'] ?? null;
        $this->signInAsNewUser('bob@example.com');

        $response = $this->upload(SampleFiles::png('b'), 'b.png', $key);

        self::assertSame(201, $response->getStatusCode());
        self::assertNotSame($annas, $this->json($response)['id'] ?? null);
    }

    public function testClientFileNamesNeverChooseTheStoragePath(): void
    {
        $first = $this->uploadDocument(SampleFiles::png('1'), '../../x.png');
        $second = $this->uploadDocument(SampleFiles::png('2'), '../../x.png');

        $files = $this->storedFiles();
        self::assertCount(2, $files);
        foreach ($files as $file) {
            self::assertMatchesRegularExpression('#/\d{4}/\d{2}/('.$first.'|'.$second.')\.png$#', $file);
        }
        self::assertFileDoesNotExist(\dirname($this->documentsDir(), 2).'/x.png');
        $this->client->request('GET', '/api/documents/'.$first);
        self::assertSame('x.png', $this->json($this->client->getResponse())['fileName'] ?? null);
    }

    public function testAnUploadThatDidNotArriveCompletelyLeavesNothing(): void
    {
        $partial = new \Symfony\Component\HttpFoundation\File\UploadedFile(
            (string) tempnam(sys_get_temp_dir(), 'partial'),
            'partial.png',
            null,
            \UPLOAD_ERR_PARTIAL,
            true,
        );
        $this->client->request('POST', '/api/documents', [], ['file' => $partial], ['HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122()]);

        $this->assertProblem(422, 'validation_failed', 'file');
        self::assertSame(0, $this->documentCount());
        self::assertSame([], $this->storedFiles());
    }

    public function testABodyLargerThanPhpAcceptsIsAJsonPayloadTooLarge(): void
    {
        $this->client->request('POST', '/api/documents', [], [], [
            'HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122(),
            'CONTENT_TYPE' => 'multipart/form-data; boundary=x',
            'CONTENT_LENGTH' => (string) (12 * 1024 * 1024),
        ]);

        $this->assertProblem(413, 'file_too_large');
    }

    private function documentCount(): int
    {
        $this->client->request('GET', '/api/documents?limit=100');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);

        return \count($items);
    }

    /**
     * @return list<string>
     */
    private function storedFiles(): array
    {
        $files = glob($this->documentsDir().'/*/*/*');

        return false === $files ? [] : $files;
    }

    private function mode(string $path): string
    {
        clearstatcache(true, $path);

        return \sprintf('%o', fileperms($path) & 0o777);
    }
}
