<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;

/**
 * GET /api/documents/{id}/file: after the access check nginx serves the stored file
 * (X-Accel-Redirect); the response carries the protective headers.
 */
final class DocumentFileTest extends DocumentTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testAnImageIsHandedToNginxInlineWithProtectiveHeaders(): void
    {
        $id = $this->uploadDocument(SampleFiles::png(), 'paragon.png');

        $this->client->request('GET', '/api/documents/'.$id.'/file');

        $response = $this->client->getResponse();
        self::assertSame(200, $response->getStatusCode());
        self::assertSame('', $response->getContent());
        $redirect = (string) $response->headers->get('X-Accel-Redirect');
        self::assertMatchesRegularExpression('#^/_documents/\d{4}/\d{2}/'.$id.'\.png$#', $redirect);
        self::assertFileExists($this->documentsDir().'/'.substr($redirect, \strlen('/_documents/')));
        self::assertSame('image/png', $response->headers->get('Content-Type'));
        self::assertSame('inline; filename=paragon.png', $response->headers->get('Content-Disposition'));
        self::assertSame('nosniff', $response->headers->get('X-Content-Type-Options'));
        self::assertSame("default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox", $response->headers->get('Content-Security-Policy'));
        self::assertSame('no-store, private', $response->headers->get('Cache-Control'));
    }

    public function testAPdfCanBeDownloadedAsAnAttachment(): void
    {
        $id = $this->uploadDocument(SampleFiles::pdf('x'), 'Faktura.pdf', 'invoice');

        $this->client->request('GET', '/api/documents/'.$id.'/file?disposition=attachment');

        $response = $this->client->getResponse();
        self::assertSame('application/pdf', $response->headers->get('Content-Type'));
        self::assertSame('attachment; filename=Faktura.pdf', $response->headers->get('Content-Disposition'));
        self::assertSame("default-src 'none'; frame-ancestors 'none'", $response->headers->get('Content-Security-Policy'));
    }

    public function testAFileNameCannotInjectHeaders(): void
    {
        $id = $this->uploadDocument(SampleFiles::png(), 'zażółć"; x="1.png');

        $this->client->request('GET', '/api/documents/'.$id.'/file');

        $disposition = (string) $this->client->getResponse()->headers->get('Content-Disposition');
        self::assertStringStartsWith('inline; filename="za', $disposition);
        self::assertStringContainsString("filename*=utf-8''", $disposition);
        self::assertStringNotContainsString('x="1', $disposition);
    }

    public function testAnUnknownDispositionIsRefused(): void
    {
        $id = $this->uploadDocument(SampleFiles::png());

        $this->client->request('GET', '/api/documents/'.$id.'/file?disposition=evil');

        $this->assertProblem(422, 'validation_failed', 'disposition');
    }

    public function testTooManyFileRequestsAreLimitedPerUser(): void
    {
        $id = $this->uploadDocument(SampleFiles::png());
        $this->exhaustUserLimit('document_file_user', 'anna@example.com', 600);

        $this->client->request('GET', '/api/documents/'.$id.'/file');

        $this->assertProblem(429, 'rate_limited');
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));

        $this->signInAsNewUser('bob@example.com');
        $bobs = $this->uploadDocument(SampleFiles::png());
        $this->client->request('GET', '/api/documents/'.$bobs.'/file');
        self::assertSame(200, $this->client->getResponse()->getStatusCode(), 'Limits of different users are independent.');
    }
}
