<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared\OpenApi;

use App\Tests\Integration\Document\DocumentContractCases;
use App\Tests\Integration\Document\DocumentTestCase;
use App\Tests\Integration\Support\OpenApiSpec;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\RouterInterface;

/**
 * The OpenAPI document matches the real API: the same operations as the router, and every
 * documented status provoked over HTTP with a status, content type, headers and body that
 * validate against the document.
 */
#[CoversNothing]
final class OpenApiContractTest extends DocumentTestCase
{
    use DocumentContractCases;

    /** Routes under /api that are deliberately not part of the API (test fixtures). */
    private const array EXCLUDED_ROUTES = ['test_failure'];
    private const string EMAIL = 'anna@example.com';
    private const string ERROR_SCHEMA = '#/components/schemas/ApiError';

    #[Test]
    public function theDocumentHasExactlyTheOperationsOfTheRouter(): void
    {
        $router = static::getContainer()->get('router');
        self::assertInstanceOf(RouterInterface::class, $router);

        $routed = [];
        foreach ($router->getRouteCollection()->all() as $name => $route) {
            if (\in_array($name, self::EXCLUDED_ROUTES, true) || !str_starts_with($route->getPath(), '/api')) {
                continue;
            }
            self::assertNotSame([], $route->getMethods(), $name.' must declare its methods.');
            foreach ($route->getMethods() as $method) {
                $routed[] = $method.' '.$route->getPath();
            }
        }
        sort($routed);

        self::assertSame($routed, array_keys(self::documentedStatuses()));
    }

    #[Test]
    public function everyDocumentedStatusIsProvokedAndMatchesTheDocument(): void
    {
        $this->createUser(self::EMAIL);
        $credentials = ['email' => self::EMAIL, 'password' => self::PASSWORD];
        self::assertNull(OpenApiSpec::violations(
            (object) $credentials,
            ['paths', '/api/sessions', 'post', 'requestBody', 'content', 'application/json', 'schema'],
        ));

        $cases = [
            'POST /api/sessions 204' => fn () => $this->signIn(self::EMAIL),
            'POST /api/sessions 400' => fn () => $this->post('application/json', '{"email": '),
            'POST /api/sessions 401' => fn () => $this->signIn(self::EMAIL, 'wrong password'),
            'POST /api/sessions 415' => fn () => $this->post('text/plain', 'anna@example.com'),
            'DELETE /api/sessions/current 204' => fn () => $this->signedIn('DELETE', '/api/sessions/current'),
            'DELETE /api/sessions/current 401' => fn () => $this->anonymous('DELETE', '/api/sessions/current'),
            'GET /api/users/me 200' => fn () => $this->signedIn('GET', '/api/users/me'),
            'GET /api/users/me 401' => fn () => $this->anonymous('GET', '/api/users/me'),
            ...$this->documentContractCases(self::EMAIL),
        ];

        $expected = [];
        foreach (self::documentedStatuses() as $operation => $statuses) {
            foreach (array_diff($statuses, ['500']) as $status) {
                $expected[] = $operation.' '.$status;
            }
        }
        $provoked = array_keys($cases);
        sort($expected);
        sort($provoked);
        self::assertSame($expected, $provoked, 'Every documented status except 500 needs a case, and only those.');

        foreach ($cases as $case => $send) {
            $this->client->getCookieJar()->clear();
            self::assertSame(1, preg_match('/^(\S+) (\S+) (\d{3})$/', $case, $parts), $case);
            [, $method, $path, $status] = $parts;
            $response = $send();

            self::assertSame((int) $status, $response->getStatusCode(), $case.': '.(string) $response->getContent());
            $this->assertMatchesDocumentedResponse(['paths', $path, strtolower($method), 'responses', $status], $response, $case);
        }
    }

    #[Test]
    public function realApiWideErrorsMatchTheErrorSchema(): void
    {
        $this->client->request('GET', '/api/no-such-resource');
        $this->assertMatchesDocumentedResponse(['components', 'responses', 'NotFound'], $this->client->getResponse(), '404');

        $this->client->request('DELETE', '/api/users/me');
        self::assertResponseStatusCodeSame(405);
        $this->assertMatchesDocumentedResponse(['components', 'responses', 'MethodNotAllowed'], $this->client->getResponse(), '405');

        $this->createUser(self::EMAIL);
        $this->signIn(self::EMAIL);
        $this->client->request('GET', '/api/test/failure');
        self::assertResponseStatusCodeSame(500);
        $this->assertMatchesDocumentedResponse(['components', 'responses', 'InternalServerError'], $this->client->getResponse(), '500');
    }

    /**
     * Validates content type, required headers and body against the response at this pointer,
     * following a reference to components/responses.
     *
     * @param list<string> $pointer
     */
    private function assertMatchesDocumentedResponse(array $pointer, Response $response, string $case): void
    {
        $documented = self::at($pointer);
        $reference = $documented['$ref'] ?? null;
        if (\is_string($reference)) {
            $pointer = explode('/', substr($reference, 2));
            $documented = self::at($pointer);
        }

        foreach (self::arrayAt($documented, 'headers') as $name => $header) {
            self::assertTrue($response->headers->has((string) $name), $case.': header '.$name);
            self::assertNull(OpenApiSpec::violations($response->headers->get((string) $name), [...$pointer, 'headers', (string) $name, 'schema']), $case);
        }

        $content = self::arrayAt($documented, 'content');
        if ([] === $content) {
            self::assertSame('', (string) $response->getContent(), $case.': no body is documented.');

            return;
        }
        self::assertSame(['application/json'], array_keys($content), $case);
        self::assertSame('application/json', strtok((string) $response->headers->get('Content-Type'), ';'), $case);
        $body = json_decode((string) $response->getContent(), false, flags: \JSON_THROW_ON_ERROR);
        self::assertNull(OpenApiSpec::violations($body, [...$pointer, 'content', 'application/json', 'schema']), $case);
        if ($response->getStatusCode() >= 400) {
            self::assertSame(self::ERROR_SCHEMA, self::arrayAt(self::arrayAt($content, 'application/json'), 'schema')['$ref'] ?? null, $case);
        }
    }

    private function post(string $contentType, string $body): Response
    {
        $this->client->request('POST', '/api/sessions', server: ['CONTENT_TYPE' => $contentType], content: $body);

        return $this->client->getResponse();
    }

    private function signedIn(string $method, string $path): Response
    {
        $this->signIn(self::EMAIL);

        return $this->anonymous($method, $path);
    }

    private function anonymous(string $method, string $path): Response
    {
        $this->client->request($method, $path);

        return $this->client->getResponse();
    }

    /**
     * @return array<string, list<string>> documented status codes by "METHOD /path", sorted
     */
    private static function documentedStatuses(): array
    {
        $operations = [];
        foreach (self::arrayAt(OpenApiSpec::document(), 'paths') as $path => $pathItem) {
            self::assertIsArray($pathItem);
            foreach ($pathItem as $method => $operation) {
                self::assertIsArray($operation);
                $statuses = array_map(strval(...), array_keys(self::arrayAt($operation, 'responses')));
                $operations[strtoupper((string) $method).' '.$path] = $statuses;
            }
        }
        ksort($operations);

        return $operations;
    }

    /**
     * @param list<string> $pointer
     *
     * @return array<mixed>
     */
    private static function at(array $pointer): array
    {
        $node = OpenApiSpec::document();
        foreach ($pointer as $segment) {
            $node = self::arrayAt($node, $segment);
        }

        return $node;
    }

    /**
     * @param array<mixed> $node
     *
     * @return array<mixed> the array under the key, or [] when there is none
     */
    private static function arrayAt(array $node, string $key): array
    {
        $value = $node[$key] ?? [];
        self::assertIsArray($value, $key);

        return $value;
    }
}
