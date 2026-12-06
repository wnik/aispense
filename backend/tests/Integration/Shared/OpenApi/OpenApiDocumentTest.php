<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared\OpenApi;

use App\Tests\Integration\Support\OpenApiSpec;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * The OpenAPI 3.1 document generated from the code: valid, complete for every operation and
 * status, closed schemas, and cookie authentication only.
 */
#[CoversNothing]
final class OpenApiDocumentTest extends KernelTestCase
{
    private const string ERROR_SCHEMA = '#/components/schemas/ApiError';

    #[Test]
    public function itIsAValidOpenApi31Document(): void
    {
        $document = OpenApiSpec::document();

        self::assertIsString($document['openapi'] ?? null);
        self::assertStringStartsWith('3.1.', $document['openapi']);
        self::assertNull(OpenApiSpec::metaSchemaViolations());
    }

    #[Test]
    public function itListsEveryOperationWithEveryStatus(): void
    {
        $expected = [
            'POST /api/sessions' => ['204', '400', '401', '415', '500'],
            'DELETE /api/sessions/current' => ['204', '401', '500'],
            'GET /api/users/me' => ['200', '401', '500'],
            'POST /api/documents' => ['201', '200', '401', '403', '409', '413', '415', '422', '429', '500'],
            'GET /api/documents' => ['200', '401', '422', '500'],
            'GET /api/documents/summary' => ['200', '401', '500'],
            'GET /api/documents/{id}' => ['200', '401', '404', '500'],
            'PATCH /api/documents/{id}' => ['200', '401', '403', '404', '413', '422', '500'],
            'DELETE /api/documents/{id}' => ['204', '401', '403', '404', '500'],
            'PUT /api/documents/{id}/details' => ['200', '401', '403', '404', '413', '422', '500'],
            'PUT /api/documents/{id}/lines' => ['200', '401', '403', '404', '409', '413', '422', '500'],
            'GET /api/documents/{id}/file' => ['200', '401', '404', '422', '429', '500'],
            'GET /api/categories' => ['200', '401', '500'],
            'POST /api/categories' => ['201', '200', '401', '403', '404', '413', '422', '429', '500'],
            'GET /api/vendors' => ['200', '401', '422', '500'],
            'POST /api/vendors' => ['201', '200', '401', '403', '413', '422', '429', '500'],
            'GET /api/currencies' => ['200', '401', '500'],
        ];
        $actual = array_map(static fn (array $operation): array => array_map(strval(...), array_keys(self::array($operation['responses'] ?? null))), self::operations());
        ksort($expected);
        ksort($actual);

        self::assertSame($expected, $actual);
    }

    #[Test]
    public function signInRequiresAnEmailAndAPasswordAndSetsTheCookie(): void
    {
        $signIn = self::operation('POST /api/sessions');
        $requestBody = self::array($signIn['requestBody'] ?? null);
        $schema = self::array(self::array(self::array($requestBody['content'] ?? null)['application/json'] ?? null)['schema'] ?? null);

        self::assertTrue($requestBody['required'] ?? null);
        self::assertSame(['email', 'password'], $schema['required'] ?? null);
        self::assertFalse($schema['additionalProperties'] ?? null);
        self::assertTrue(self::setCookieHeader($signIn, '204')['required'] ?? null);
        self::assertTrue(self::setCookieHeader(self::operation('DELETE /api/sessions/current'), '204')['required'] ?? null);
    }

    #[Test]
    public function theCurrentUserIsAClosedObjectWithEmailAndRoles(): void
    {
        $response = self::response(self::operation('GET /api/users/me'), '200');
        $schema = self::array(self::array(self::array($response['content'] ?? null)['application/json'] ?? null)['schema'] ?? null);

        self::assertSame(['email', 'roles'], $schema['required'] ?? null);
        self::assertSame(['email', 'roles'], array_keys(self::array($schema['properties'] ?? null)));
        self::assertFalse($schema['additionalProperties'] ?? null);
    }

    #[Test]
    public function oneClosedErrorSchemaCoversEveryError(): void
    {
        $components = self::array(OpenApiSpec::document()['components'] ?? null);
        $error = self::array(self::array($components['schemas'] ?? null)['ApiError'] ?? null);
        self::assertSame(['code', 'message'], $error['required'] ?? null);
        self::assertFalse($error['additionalProperties'] ?? null);

        $responses = self::array($components['responses'] ?? null);
        foreach (['Unauthorized', 'NotFound', 'MethodNotAllowed', 'InternalServerError'] as $name) {
            self::assertSame(self::ERROR_SCHEMA, self::jsonSchemaReference(self::array($responses[$name] ?? null)), $name);
        }
        self::assertArrayHasKey('Allow', self::array(self::array($responses['MethodNotAllowed'] ?? null)['headers'] ?? null));

        foreach (self::operations() as $key => $operation) {
            foreach (self::array($operation['responses'] ?? null) as $status => $response) {
                if ((int) $status < 400) {
                    continue;
                }
                $resolved = self::resolve(self::array($response));
                self::assertSame(self::ERROR_SCHEMA, self::jsonSchemaReference($resolved), $key.' '.$status);
            }
        }
    }

    #[Test]
    public function theOnlySecuritySchemeIsTheSessionCookie(): void
    {
        $schemes = self::array(self::array(OpenApiSpec::document()['components'] ?? null)['securitySchemes'] ?? null);

        self::assertSame(['sessionCookie'], array_keys($schemes));
        $scheme = self::array($schemes['sessionCookie'] ?? null);
        self::assertSame('apiKey', $scheme['type'] ?? null);
        self::assertSame('cookie', $scheme['in'] ?? null);
        self::assertSame('__Host-jwt', $scheme['name'] ?? null);
        self::assertStringNotContainsStringIgnoringCase('bearer', OpenApiSpec::json());
    }

    #[Test]
    public function everyOperationExceptSigningInRequiresTheCookie(): void
    {
        self::assertArrayNotHasKey('security', self::operation('POST /api/sessions'));
        self::assertArrayNotHasKey('security', OpenApiSpec::document());
        foreach (self::operations() as $key => $operation) {
            if ('POST /api/sessions' === $key) {
                continue;
            }
            self::assertSame([['sessionCookie' => []]], $operation['security'] ?? null, $key);
        }
    }

    #[Test]
    public function itHasNoTestOrDocsPath(): void
    {
        $paths = array_keys(self::array(OpenApiSpec::document()['paths'] ?? null));
        sort($paths);

        self::assertSame(
            [
                '/api/categories',
                '/api/currencies',
                '/api/documents',
                '/api/documents/summary',
                '/api/documents/{id}',
                '/api/documents/{id}/details',
                '/api/documents/{id}/file',
                '/api/documents/{id}/lines',
                '/api/sessions',
                '/api/sessions/current',
                '/api/users/me',
                '/api/vendors',
            ],
            $paths,
        );
    }

    /**
     * @return array<string, array<mixed>> operations by "METHOD /path"
     */
    private static function operations(): array
    {
        $operations = [];
        foreach (self::array(OpenApiSpec::document()['paths'] ?? null) as $path => $pathItem) {
            foreach (self::array($pathItem) as $method => $operation) {
                $operations[strtoupper((string) $method).' '.$path] = self::array($operation);
            }
        }

        return $operations;
    }

    /**
     * @return array<mixed> the operation "METHOD /path"
     */
    private static function operation(string $key): array
    {
        return self::array(self::operations()[$key] ?? null);
    }

    /**
     * @param array<mixed> $operation
     *
     * @return array<mixed>
     */
    private static function response(array $operation, string $status): array
    {
        return self::resolve(self::array(self::array($operation['responses'] ?? null)[$status] ?? null));
    }

    /**
     * @param array<mixed> $operation
     *
     * @return array<mixed>
     */
    private static function setCookieHeader(array $operation, string $status): array
    {
        return self::array(self::array(self::response($operation, $status)['headers'] ?? null)['Set-Cookie'] ?? null);
    }

    /**
     * Follows a "#/components/responses/<name>" reference.
     *
     * @param array<mixed> $response
     *
     * @return array<mixed>
     */
    private static function resolve(array $response): array
    {
        $reference = $response['$ref'] ?? null;
        if (!\is_string($reference)) {
            return $response;
        }
        $name = substr($reference, \strlen('#/components/responses/'));

        return self::array(self::array(self::array(OpenApiSpec::document()['components'] ?? null)['responses'] ?? null)[$name] ?? null);
    }

    /**
     * @param array<mixed> $response
     */
    private static function jsonSchemaReference(array $response): mixed
    {
        return self::array(self::array(self::array($response['content'] ?? null)['application/json'] ?? null)['schema'] ?? null)['$ref'] ?? null;
    }

    /**
     * @return array<mixed>
     */
    private static function array(mixed $value): array
    {
        self::assertIsArray($value);

        return $value;
    }
}
