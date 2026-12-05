<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared\OpenApi;

use App\Tests\Integration\Support\EnvironmentKernel;
use App\Tests\Integration\Support\OpenApiSpec;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * In the dev environment, anonymous: the OpenAPI document and a self-hosted Swagger UI under
 * /api/docs, read-only.
 */
#[CoversNothing]
final class ApiDocsDevTest extends KernelTestCase
{
    private const array ASSET_CONTENT_TYPES = [
        '/api/docs/assets/swagger-ui-bundle.js' => 'application/javascript',
        '/api/docs/assets/swagger-ui.css' => 'text/css; charset=UTF-8',
    ];

    #[Test]
    public function theDocumentIsServedAsJson(): void
    {
        $response = EnvironmentKernel::request('dev', 'GET', '/api/docs/openapi.json');

        self::assertSame(200, $response->getStatusCode());
        self::assertSame('application/json', $response->headers->get('Content-Type'));
        // The same document the contract and document tests validate.
        self::assertSame(OpenApiSpec::document(), json_decode((string) $response->getContent(), true, flags: \JSON_THROW_ON_ERROR));
    }

    #[Test]
    public function swaggerUiLoadsTheDocumentAndOnlySameOriginAssets(): void
    {
        $response = EnvironmentKernel::request('dev', 'GET', '/api/docs');

        self::assertSame(200, $response->getStatusCode());
        self::assertStringStartsWith('text/html', (string) $response->headers->get('Content-Type'));
        $page = (string) $response->getContent();
        self::assertStringContainsString("url: '/api/docs/openapi.json'", $page);
        self::assertStringContainsString('validatorUrl: null', $page);
        self::assertDoesNotMatchRegularExpression('~https?://|//[a-z]~i', $page, 'The page must load nothing from another origin.');

        preg_match_all('~(?:src|href)="(/[^"]*)"~', $page, $matches);
        $referenced = $matches[1];
        sort($referenced);
        self::assertSame(array_keys(self::ASSET_CONTENT_TYPES), $referenced);
        foreach (self::ASSET_CONTENT_TYPES as $path => $contentType) {
            $asset = EnvironmentKernel::request('dev', 'GET', $path);
            self::assertSame(200, $asset->getStatusCode(), $path);
            self::assertSame($contentType, $asset->headers->get('Content-Type'), $path);
        }
    }

    /**
     * @return iterable<string, array{0: string, 1: string}>
     */
    public static function writesToDocsPaths(): iterable
    {
        foreach (['POST', 'PUT', 'DELETE'] as $method) {
            foreach (['/api/docs', '/api/docs/openapi.json', '/api/docs/assets/swagger-ui-bundle.js'] as $path) {
                yield $method.' '.$path => [$method, $path];
            }
        }
    }

    #[Test]
    #[DataProvider('writesToDocsPaths')]
    public function theDocsAreReadOnly(string $method, string $path): void
    {
        $response = EnvironmentKernel::request('dev', $method, $path);

        self::assertSame(405, $response->getStatusCode());
        self::assertSame('GET', $response->headers->get('Allow'));
    }
}
