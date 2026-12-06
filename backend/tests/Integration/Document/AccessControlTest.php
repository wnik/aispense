<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;
use Symfony\Component\Uid\Uuid;

/**
 * Every Document endpoint needs a session, shows only the user's own data (another user's
 * document is an unknown one) and refuses cross-site writes.
 */
final class AccessControlTest extends DocumentTestCase
{
    private const string UNKNOWN_ID = '01937a4e-0000-7000-8000-000000000000';

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function routes(): iterable
    {
        yield 'upload' => ['POST', '/api/documents'];
        yield 'list' => ['GET', '/api/documents'];
        yield 'summary' => ['GET', '/api/documents/summary'];
        yield 'show' => ['GET', '/api/documents/'.self::UNKNOWN_ID];
        yield 'update' => ['PATCH', '/api/documents/'.self::UNKNOWN_ID];
        yield 'delete' => ['DELETE', '/api/documents/'.self::UNKNOWN_ID];
        yield 'details' => ['PUT', '/api/documents/'.self::UNKNOWN_ID.'/details'];
        yield 'lines' => ['PUT', '/api/documents/'.self::UNKNOWN_ID.'/lines'];
        yield 'file' => ['GET', '/api/documents/'.self::UNKNOWN_ID.'/file'];
        yield 'categories' => ['GET', '/api/categories'];
        yield 'create category' => ['POST', '/api/categories'];
        yield 'vendors' => ['GET', '/api/vendors'];
        yield 'create vendor' => ['POST', '/api/vendors'];
        yield 'currencies' => ['GET', '/api/currencies'];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('routes')]
    public function testEveryRouteNeedsASession(string $method, string $uri): void
    {
        $this->client->jsonRequest($method, $uri, []);

        $this->assertErrorJson(401);
    }

    /**
     * @return iterable<string, array{string, string, array<string, mixed>}>
     */
    public static function documentRoutes(): iterable
    {
        yield 'show' => ['GET', '', []];
        yield 'update' => ['PATCH', '', ['kind' => 'bill']];
        yield 'details' => ['PUT', '/details', []];
        yield 'lines' => ['PUT', '/lines', ['items' => [], 'vatLines' => []]];
        yield 'file' => ['GET', '/file', []];
        yield 'delete' => ['DELETE', '', []];
    }

    /**
     * @param array<string, mixed> $body
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('documentRoutes')]
    public function testAnotherUsersDocumentIsNotFoundLikeAnUnknownOne(string $method, string $suffix, array $body): void
    {
        $this->signInAsNewUser('anna@example.com');
        $annas = $this->uploadDocument(SampleFiles::png());
        $this->completeDetails($annas);
        $before = $this->document($annas);
        $this->signInAsNewUser('bob@example.com');

        // Valid details of Bob's own vendor and a system category: only the document is foreign.
        $send = fn (string $id): \Symfony\Component\HttpFoundation\Response => '/details' === $suffix
            ? $this->completeDetails($id)
            : $this->send($method, '/api/documents/'.$id.$suffix, $body);

        $other = $send($annas);
        $otherBody = $this->assertProblem(404, 'not_found', null, $other);
        $unknown = $send(self::UNKNOWN_ID);
        $unknownBody = $this->assertProblem(404, 'not_found', null, $unknown);

        self::assertSame($unknownBody, $otherBody);
        $this->signIn('anna@example.com');
        self::assertSame($before, $this->document($annas), 'The other user changed nothing.');
    }

    public function testAnotherUsersVendorAndCategoryCannotBeUsed(): void
    {
        $this->signInAsNewUser('anna@example.com');
        $annasVendor = $this->vendorId('Anna shop');
        $annasCategory = $this->json($this->send('POST', '/api/categories', ['name' => 'Anna only']))['id'] ?? null;
        self::assertIsString($annasCategory);
        $this->signInAsNewUser('bob@example.com');
        $bobs = $this->uploadDocument(SampleFiles::png());

        $this->completeDetails($bobs, ['vendorId' => $annasVendor]);
        $this->assertProblem(404, 'not_found');
        $this->completeDetails($bobs, ['categoryId' => $annasCategory]);
        $this->assertProblem(404, 'not_found');
        $this->send('POST', '/api/categories', ['name' => 'Sub', 'parentId' => $annasCategory]);
        $this->assertProblem(404, 'not_found');

        self::assertNotContains($annasCategory, array_column($this->categories(), 'id'));
        $this->client->request('GET', '/api/vendors');
        $vendors = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($vendors);
        self::assertNotContains($annasVendor, array_column($vendors, 'id'));
    }

    public function testOwnerFieldsSentByTheClientAreIgnored(): void
    {
        $this->signInAsNewUser('anna@example.com');
        $annas = $this->uploadDocument(SampleFiles::png());
        $this->signInAsNewUser('bob@example.com');

        $bobs = $this->upload(SampleFiles::png('b'), 'b.png', null, ['owner' => '1', 'ownerId' => '1', 'owner_id' => '1']);
        self::assertSame(201, $bobs->getStatusCode());
        $this->send('PATCH', '/api/documents/'.$annas.'?owner_id=1', ['owner' => 1, 'ownerId' => 1]);
        $this->assertProblem(404, 'not_found');

        $this->client->request('GET', '/api/documents?owner_id=1&ownerId=1');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);
        self::assertSame([$this->json($bobs)['id'] ?? null], array_column($items, 'id'));
    }

    /**
     * @return iterable<string, array{array<string, string>}>
     */
    public static function crossSiteMarkers(): iterable
    {
        yield 'fetch metadata' => [['HTTP_SEC_FETCH_SITE' => 'cross-site']];
        yield 'same-site subdomain' => [['HTTP_SEC_FETCH_SITE' => 'same-site']];
        yield 'foreign origin' => [['HTTP_ORIGIN' => 'https://evil.example']];
    }

    /**
     * @param array<string, string> $marker
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('crossSiteMarkers')]
    public function testCrossSiteWritesAreRefused(array $marker): void
    {
        $this->signInAsNewUser('anna@example.com');
        $id = $this->uploadDocument(SampleFiles::png());
        $server = $marker + ['CONTENT_TYPE' => 'application/json'];

        $this->client->request('POST', '/api/documents', ['kind' => 'receipt'], ['file' => SampleFiles::uploaded(SampleFiles::png('x'), 'x.png')], $marker + ['HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122()]);
        $this->assertProblem(403, 'cross_origin_request');
        foreach ([['PATCH', ''], ['PUT', '/details'], ['PUT', '/lines'], ['DELETE', '']] as [$method, $suffix]) {
            $this->client->request($method, '/api/documents/'.$id.$suffix, [], [], $server, '{"kind":"bill"}');
            $this->assertProblem(403, 'cross_origin_request');
        }
        $this->client->request('POST', '/api/categories', [], [], $server, '{"name":"Evil"}');
        $this->assertProblem(403, 'cross_origin_request');

        $this->client->request('GET', '/api/documents');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);
        self::assertSame([$id], array_column($items, 'id'));
        self::assertSame('receipt', $this->document($id)['kind'] ?? null);
    }

    public function testSameOriginRequestsAreAccepted(): void
    {
        $this->signInAsNewUser('anna@example.com');
        $id = $this->uploadDocument(SampleFiles::png());

        $this->client->request('PATCH', '/api/documents/'.$id, [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_SEC_FETCH_SITE' => 'same-origin', 'HTTP_ORIGIN' => 'https://localhost'], '{"kind":"bill"}');

        self::assertSame(200, $this->client->getResponse()->getStatusCode(), (string) $this->client->getResponse()->getContent());
    }
}
