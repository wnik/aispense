<?php

declare(strict_types=1);

namespace App\Tests\Integration\Identity;

use App\Tests\Integration\ApiTestCase;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Signing in, the session cookie, GET /api/me and POST /api/logout over real HTTP requests.
 */
#[CoversNothing]
final class SessionTest extends ApiTestCase
{
    private const string EMAIL = 'anna@example.com';

    protected function setUp(): void
    {
        parent::setUp();
        $this->createUser(self::EMAIL);
    }

    #[Test]
    public function signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken(): void
    {
        $response = $this->signIn(self::EMAIL);

        self::assertSame(204, $response->getStatusCode());
        self::assertSame('', (string) $response->getContent());
        $cookie = $this->jwtCookie($response);
        self::assertNotNull($cookie);
        self::assertTrue($cookie->isHttpOnly());
        self::assertTrue($cookie->isSecure());
        self::assertSame(Cookie::SAMESITE_STRICT, $cookie->getSameSite());
        self::assertSame('/', $cookie->getPath());
        self::assertNull($cookie->getDomain());
        self::assertSame(3600, $cookie->getMaxAge());
    }

    #[Test]
    public function aWrongPasswordIsRejectedWithoutACookie(): void
    {
        $response = $this->signIn(self::EMAIL, 'wrong password');

        self::assertSame(401, $response->getStatusCode());
        self::assertSame(['code' => 401, 'message' => 'Invalid credentials.'], $this->json($response));
        self::assertNull($this->jwtCookie($response));
    }

    #[Test]
    public function theCookieIdentifiesTheSignedInUser(): void
    {
        $this->signIn(self::EMAIL);

        $this->client->request('GET', '/api/me');

        self::assertResponseIsSuccessful();
        self::assertSame(
            ['email' => self::EMAIL, 'roles' => ['ROLE_USER']],
            $this->json($this->client->getResponse()),
        );
    }

    #[Test]
    public function withoutACookieTheApiAnswers401(): void
    {
        $this->client->request('GET', '/api/me');

        self::assertResponseStatusCodeSame(401);
        self::assertSame(401, $this->json($this->client->getResponse())['code'] ?? null);
    }

    #[Test]
    public function aTokenInTheAuthorizationHeaderIsIgnored(): void
    {
        $token = $this->jwtCookie($this->signIn(self::EMAIL))?->getValue();
        self::assertIsString($token);
        $this->client->getCookieJar()->clear();

        $this->client->request('GET', '/api/me', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$token]);

        self::assertResponseStatusCodeSame(401);
    }

    #[Test]
    public function loggingOutExpiresTheCookieAndEndsTheSession(): void
    {
        $this->signIn(self::EMAIL);

        $this->client->request('POST', '/api/logout');

        self::assertResponseStatusCodeSame(204);
        $cookie = $this->jwtCookie($this->client->getResponse());
        self::assertNotNull($cookie);
        self::assertTrue($cookie->isCleared());
        self::assertTrue($cookie->isHttpOnly());
        self::assertTrue($cookie->isSecure());
        self::assertSame(Cookie::SAMESITE_STRICT, $cookie->getSameSite());

        $this->client->request('GET', '/api/me');
        self::assertResponseStatusCodeSame(401);
    }

    #[Test]
    public function logoutRequiresPost(): void
    {
        $this->signIn(self::EMAIL);

        $this->client->request('GET', '/api/logout');

        self::assertResponseStatusCodeSame(405);
    }
}
