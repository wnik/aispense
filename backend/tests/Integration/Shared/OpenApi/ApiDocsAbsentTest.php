<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared\OpenApi;

use App\Tests\Integration\ApiTestCase;
use App\Tests\Integration\Support\EnvironmentKernel;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;

/**
 * Outside dev the API docs do not exist: the production kernel has no docs route and answers
 * 404 on every docs path, from the application itself, with or without a session.
 */
#[CoversNothing]
final class ApiDocsAbsentTest extends ApiTestCase
{
    private const string EMAIL = 'anna@example.com';

    #[Test]
    public function theProductionRouterHasNoDocsRoute(): void
    {
        $routes = EnvironmentKernel::routeNames('prod');

        self::assertContains('api_users_show_current', $routes);
        self::assertSame([], array_values(array_filter($routes, static fn (string $name): bool => str_starts_with($name, 'api_docs'))));
    }

    /**
     * @return iterable<string, array{0: string}>
     */
    public static function docsPaths(): iterable
    {
        yield 'Swagger UI' => ['/api/docs'];
        yield 'document' => ['/api/docs/openapi.json'];
        yield 'script asset' => ['/api/docs/assets/swagger-ui-bundle.js'];
        yield 'style asset' => ['/api/docs/assets/swagger-ui.css'];
    }

    #[Test]
    #[DataProvider('docsPaths')]
    public function withoutASessionDocsPathsAre404(string $path): void
    {
        $this->assertErrorJson(404, EnvironmentKernel::request('prod', 'GET', $path));
    }

    #[Test]
    #[DataProvider('docsPaths')]
    public function withASessionDocsPathsAre404(string $path): void
    {
        $this->createUser(self::EMAIL);
        $token = (string) $this->jwtCookie($this->signIn(self::EMAIL))?->getValue();
        self::assertNotSame('', $token);
        // The JWT user provider needs no database, so the production kernel accepts this session.
        self::assertSame(200, EnvironmentKernel::request('prod', 'GET', '/api/users/me', [self::JWT_COOKIE => $token])->getStatusCode());

        $this->assertErrorJson(404, EnvironmentKernel::request('prod', 'GET', $path, [self::JWT_COOKIE => $token]));
    }
}
