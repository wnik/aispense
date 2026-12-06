<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;
use Closure;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Uid\Uuid;

/**
 * One request per documented status of the Document endpoints, for the OpenAPI contract test.
 * Every case signs in itself (the contract test clears the cookies before each case).
 *
 * @phpstan-require-extends DocumentTestCase
 */
trait DocumentContractCases
{
    private const string UNKNOWN_DOCUMENT = '01937a4e-0000-7000-8000-000000000000';

    /**
     * Changes of one document by suffix of /api/documents/{id}: method, valid body (null: valid
     * details of the user's own vendor and a system category) and an invalid body.
     */
    private const array CHANGES = [
        '' => ['PATCH', ['kind' => 'bill'], ['kind' => 'ticket']],
        '/details' => ['PUT', null, []],
        '/lines' => ['PUT', ['items' => [], 'vatLines' => []], ['items' => [['description' => '']], 'vatLines' => []]],
    ];

    /**
     * @return array<string, Closure(): Response> by "METHOD /path status"
     */
    private function documentContractCases(string $email): array
    {
        return [
            ...$this->uploadCases($email),
            ...$this->documentCases($email),
            ...$this->documentChangeCases($email),
            ...$this->documentFileCases($email),
            ...$this->catalogCases($email),
        ];
    }

    /**
     * @return array<string, Closure(): Response>
     */
    private function uploadCases(string $email): array
    {
        $key = Uuid::v4()->toRfc4122();

        return [
            'POST /api/documents 201' => fn (): Response => $this->uploadSignedIn($email, SampleFiles::png('contract'), $key),
            'POST /api/documents 200' => fn (): Response => $this->uploadSignedIn($email, SampleFiles::png('contract'), $key),
            'POST /api/documents 409' => fn (): Response => $this->uploadSignedIn($email, SampleFiles::png('another file'), $key),
            'POST /api/documents 401' => fn (): Response => $this->upload(SampleFiles::png()),
            'POST /api/documents 403' => fn (): Response => $this->sendCrossSite($email, 'POST', '/api/documents'),
            'POST /api/documents 413' => function () use ($email): Response {
                $this->signIn($email);
                $this->client->request('POST', '/api/documents', [], [], [
                    'HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122(),
                    'CONTENT_TYPE' => 'multipart/form-data; boundary=x',
                    'CONTENT_LENGTH' => (string) (12 * 1024 * 1024),
                ]);

                return $this->client->getResponse();
            },
            'POST /api/documents 415' => fn (): Response => $this->uploadSignedIn($email, 'plain text'),
            'POST /api/documents 422' => fn (): Response => $this->uploadSignedIn($email, ''),
            'POST /api/documents 429' => function (): Response {
                $this->limitedUser('uploads@example.com', 'document_upload_user', 200);

                return $this->upload(SampleFiles::png());
            },
        ];
    }

    /**
     * @return array<string, Closure(): Response>
     */
    private function documentCases(string $email): array
    {
        $unknown = '/api/documents/'.self::UNKNOWN_DOCUMENT;

        return [
            'GET /api/documents 200' => fn (): Response => $this->sendSignedIn($email, 'GET', '/api/documents'),
            'GET /api/documents 401' => fn (): Response => $this->send('GET', '/api/documents'),
            'GET /api/documents 422' => fn (): Response => $this->sendSignedIn($email, 'GET', '/api/documents?limit=0'),
            'GET /api/documents/summary 200' => fn (): Response => $this->sendSignedIn($email, 'GET', '/api/documents/summary'),
            'GET /api/documents/summary 401' => fn (): Response => $this->send('GET', '/api/documents/summary'),
            'GET /api/documents/{id} 200' => fn (): Response => $this->send('GET', '/api/documents/'.$this->newDocument($email)),
            'GET /api/documents/{id} 401' => fn (): Response => $this->send('GET', $unknown),
            'GET /api/documents/{id} 404' => fn (): Response => $this->sendSignedIn($email, 'GET', $unknown),
            'DELETE /api/documents/{id} 204' => fn (): Response => $this->send('DELETE', '/api/documents/'.$this->newDocument($email)),
            'DELETE /api/documents/{id} 401' => fn (): Response => $this->send('DELETE', $unknown),
            'DELETE /api/documents/{id} 403' => fn (): Response => $this->sendCrossSite($email, 'DELETE', '/api/documents/'.$this->newDocument($email)),
            'DELETE /api/documents/{id} 404' => fn (): Response => $this->sendSignedIn($email, 'DELETE', $unknown),
            'GET /api/currencies 200' => fn (): Response => $this->sendSignedIn($email, 'GET', '/api/currencies'),
            'GET /api/currencies 401' => fn (): Response => $this->send('GET', '/api/currencies'),
        ];
    }

    /**
     * @return array<string, Closure(): Response>
     */
    private function documentChangeCases(string $email): array
    {
        $cases = [];
        foreach (self::CHANGES as $suffix => [$method, $valid, $invalid]) {
            $operation = $method.' /api/documents/{id}'.$suffix;
            $cases[$operation.' 200'] = fn (): Response => $this->changeDocument($email, $method, $this->newDocument($email), $suffix, $valid);
            $cases[$operation.' 401'] = fn (): Response => $this->send($method, '/api/documents/'.self::UNKNOWN_DOCUMENT.$suffix, $valid ?? []);
            $cases[$operation.' 403'] = fn (): Response => $this->sendCrossSite($email, $method, '/api/documents/'.$this->newDocument($email).$suffix);
            $cases[$operation.' 404'] = fn (): Response => $this->changeDocument($email, $method, self::UNKNOWN_DOCUMENT, $suffix, $valid);
            $cases[$operation.' 413'] = fn (): Response => $this->send($method, '/api/documents/'.$this->newDocument($email).$suffix, self::tooLargeBody());
            $cases[$operation.' 422'] = fn (): Response => $this->changeDocument($email, $method, $this->newDocument($email), $suffix, $invalid);
        }
        $cases['PUT /api/documents/{id}/lines 409'] = fn (): Response => $this->send('PUT', '/api/documents/'.$this->newDocument($email).'/lines', ['items' => [], 'vatLines' => []]);

        return $cases;
    }

    /**
     * @return array<string, Closure(): Response>
     */
    private function documentFileCases(string $email): array
    {
        return [
            'GET /api/documents/{id}/file 200' => fn (): Response => $this->send('GET', '/api/documents/'.$this->newDocument($email).'/file'),
            'GET /api/documents/{id}/file 401' => fn (): Response => $this->send('GET', '/api/documents/'.self::UNKNOWN_DOCUMENT.'/file'),
            'GET /api/documents/{id}/file 404' => fn (): Response => $this->sendSignedIn($email, 'GET', '/api/documents/'.self::UNKNOWN_DOCUMENT.'/file'),
            'GET /api/documents/{id}/file 422' => fn (): Response => $this->send('GET', '/api/documents/'.$this->newDocument($email).'/file?disposition=evil'),
            'GET /api/documents/{id}/file 429' => function (): Response {
                $this->createUser('files@example.com');
                $this->signIn('files@example.com');
                $id = $this->uploadDocument(SampleFiles::png());
                $this->exhaustUserLimit('document_file_user', 'files@example.com', 600);

                return $this->send('GET', '/api/documents/'.$id.'/file');
            },
        ];
    }

    /**
     * @return array<string, Closure(): Response>
     */
    private function catalogCases(string $email): array
    {
        $cases = [];
        foreach (['/api/categories', '/api/vendors'] as $uri) {
            $cases['GET '.$uri.' 200'] = fn (): Response => $this->sendSignedIn($email, 'GET', $uri);
            $cases['GET '.$uri.' 401'] = fn (): Response => $this->send('GET', $uri);
            $cases['POST '.$uri.' 201'] = fn (): Response => $this->sendSignedIn($email, 'POST', $uri, ['name' => 'Hobby']);
            $cases['POST '.$uri.' 200'] = fn (): Response => $this->sendSignedIn($email, 'POST', $uri, ['name' => 'Hobby']);
            $cases['POST '.$uri.' 401'] = fn (): Response => $this->send('POST', $uri, ['name' => 'Hobby']);
            $cases['POST '.$uri.' 403'] = fn (): Response => $this->sendCrossSite($email, 'POST', $uri);
            $cases['POST '.$uri.' 413'] = fn (): Response => $this->sendSignedIn($email, 'POST', $uri, self::tooLargeBody());
            $cases['POST '.$uri.' 422'] = fn (): Response => $this->sendSignedIn($email, 'POST', $uri, ['name' => '']);
            $cases['POST '.$uri.' 429'] = function () use ($uri): Response {
                $this->limitedUser(basename($uri).'@example.com', 'catalog_create_user', 60);

                return $this->send('POST', $uri, ['name' => 'Hobby']);
            };
        }
        $cases['GET /api/vendors 422'] = fn (): Response => $this->sendSignedIn($email, 'GET', '/api/vendors?q='.str_repeat('a', 201));
        $cases['POST /api/categories 404'] = fn (): Response => $this->sendSignedIn($email, 'POST', '/api/categories', ['name' => 'Orphan', 'parentId' => self::UNKNOWN_DOCUMENT]);

        return $cases;
    }

    /**
     * Signs in and changes the document; details and lines need the document's details first.
     *
     * @param array<mixed>|null $body null: valid details
     */
    private function changeDocument(string $email, string $method, string $id, string $suffix, ?array $body): Response
    {
        $this->signIn($email);
        if (null === $body) {
            return $this->completeDetails($id);
        }
        if ('/lines' === $suffix && self::UNKNOWN_DOCUMENT !== $id) {
            $this->completeDetails($id);
        }

        return $this->send($method, '/api/documents/'.$id.$suffix, $body);
    }

    /**
     * Signs in and uploads a new draft; the client stays signed in.
     */
    private function newDocument(string $email): string
    {
        $this->signIn($email);

        return $this->uploadDocument(SampleFiles::png());
    }

    private function uploadSignedIn(string $email, string $content, ?string $idempotencyKey = null): Response
    {
        $this->signIn($email);

        return $this->upload($content, 'a.png', $idempotencyKey);
    }

    /**
     * @param array<mixed> $body
     */
    private function sendSignedIn(string $email, string $method, string $uri, array $body = []): Response
    {
        $this->signIn($email);

        return $this->send($method, $uri, $body);
    }

    private function sendCrossSite(string $email, string $method, string $uri): Response
    {
        $this->signIn($email);
        $this->client->request($method, $uri, [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_SEC_FETCH_SITE' => 'cross-site'], '{}');

        return $this->client->getResponse();
    }

    /**
     * A new user, signed in, who has used up this rate limit.
     */
    private function limitedUser(string $email, string $limiter, int $tokens): void
    {
        $this->createUser($email);
        $this->signIn($email);
        $this->exhaustUserLimit($limiter, $email, $tokens);
    }

    /**
     * @return array{padding: string} a JSON body over the 256 KiB limit
     */
    private static function tooLargeBody(): array
    {
        return ['padding' => str_repeat('x', 300 * 1024)];
    }
}
