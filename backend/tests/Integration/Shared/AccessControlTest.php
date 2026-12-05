<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared;

use App\Tests\Integration\ApiTestCase;
use App\Tests\Integration\Support\EnvironmentKernel;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Component\Routing\RouterInterface;

/**
 * Least public access: without a cookie, only signing in is served; every other route and
 * method of the router answers 401. In dev, only the exact docs paths are public.
 */
#[CoversNothing]
final class AccessControlTest extends ApiTestCase
{
    private const string EMAIL = 'anna@example.com';
    private const string PUBLIC_ROUTE = 'api_sessions_create';
    private const array ANY_METHOD = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

    #[Test]
    public function onlySigningInIsServedWithoutASession(): void
    {
        $this->createUser(self::EMAIL);
        $router = static::getContainer()->get('router');
        self::assertInstanceOf(RouterInterface::class, $router);

        $swept = [];
        foreach ($router->getRouteCollection()->all() as $name => $route) {
            self::assertStringNotContainsString('{', $route->getPath(), $name.' has a parameter the sweep cannot fill.');
            foreach ([] === $route->getMethods() ? self::ANY_METHOD : $route->getMethods() as $method) {
                $this->client->getCookieJar()->clear();
                $this->client->jsonRequest($method, $route->getPath(), ['email' => self::EMAIL, 'password' => self::PASSWORD]);
                $swept[] = $method.' '.$route->getPath();

                if (self::PUBLIC_ROUTE === $name) {
                    self::assertResponseStatusCodeSame(204);
                    continue;
                }
                $this->assertErrorJson(401);
            }
        }

        self::assertContains('POST /api/sessions', $swept);
        self::assertContains('DELETE /api/sessions/current', $swept);
        self::assertContains('GET /api/users/me', $swept);
        self::assertContains('GET /api/test/failure', $swept);
    }

    #[Test]
    public function inDevAPathSharingTheDocsPrefixIsNotServed(): void
    {
        foreach (['/api/docsx', '/api/docs/openapi.jsonx', '/api/docs/assets/index.html'] as $path) {
            $response = EnvironmentKernel::request('dev', 'GET', $path);

            self::assertContains($response->getStatusCode(), [401, 404], $path);
        }
    }
}
