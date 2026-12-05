<?php

declare(strict_types=1);

namespace App\Tests\Integration\Identity;

use App\Tests\Integration\ApiTestCase;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Component\HttpFoundation\Cookie;

/**
 * Signing in (POST /api/sessions), the session cookie and signing out (DELETE /api/sessions/current)
 * over real HTTP requests.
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
        self::assertNull($response->headers->get('Location'));
        $token = (string) $cookie->getValue();
        self::assertNotSame('', $token);
        $response->headers->remove('Set-Cookie');
        self::assertStringNotContainsString($token, (string) $response->headers);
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
    public function anUnknownEmailIsRejectedWithoutACookie(): void
    {
        $response = $this->signIn('nobody@example.com');

        self::assertSame(401, $response->getStatusCode());
        self::assertSame(['code' => 401, 'message' => 'Invalid credentials.'], $this->json($response));
        self::assertNull($this->jwtCookie($response));
    }

    /**
     * @return iterable<string, array{0: string, 1: string, 2: int}>
     */
    public static function invalidSignInRequests(): iterable
    {
        yield 'malformed JSON' => ['application/json', '{"email": "anna@example.com", ', 400];
        yield 'missing email' => ['application/json', '{"password": "correct horse battery"}', 400];
        yield 'missing password' => ['application/json', '{"email": "anna@example.com"}', 400];
        yield 'non-string email' => ['application/json', '{"email": 42, "password": "correct horse battery"}', 400];
        yield 'non-string password' => ['application/json', '{"email": "anna@example.com", "password": ["x"]}', 400];
        yield 'empty password' => ['application/json', '{"email": "anna@example.com", "password": ""}', 401];
        yield 'empty email' => ['application/json', '{"email": "", "password": "correct horse battery"}', 401];
        yield 'not JSON' => ['text/plain', 'anna@example.com correct horse battery', 415];
        yield 'form-encoded' => ['application/x-www-form-urlencoded', 'email=anna%40example.com&password=correct+horse+battery', 415];
    }

    #[Test]
    #[DataProvider('invalidSignInRequests')]
    public function invalidSignInInputIsAnErrorJsonWithoutACookie(string $contentType, string $body, int $status): void
    {
        $this->client->request('POST', '/api/sessions', server: ['CONTENT_TYPE' => $contentType], content: $body);

        $this->assertErrorJson($status);
        self::assertNull($this->jwtCookie($this->client->getResponse()));
    }

    #[Test]
    public function signingInTwiceIssuesACookieEachTime(): void
    {
        self::assertSame(204, $this->signIn(self::EMAIL)->getStatusCode());
        $second = $this->signIn(self::EMAIL);

        self::assertSame(204, $second->getStatusCode());
        self::assertNotNull($this->jwtCookie($second));
        $this->client->request('GET', '/api/users/me');
        self::assertResponseIsSuccessful();
    }

    #[Test]
    public function aTokenInTheAuthorizationHeaderIsIgnored(): void
    {
        $token = $this->jwtCookie($this->signIn(self::EMAIL))?->getValue();
        self::assertIsString($token);
        $this->client->getCookieJar()->clear();

        $this->client->request('GET', '/api/users/me', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$token]);

        $this->assertErrorJson(401);
    }

    #[Test]
    public function signingOutExpiresTheCookieAndEndsTheSession(): void
    {
        $this->signIn(self::EMAIL);

        $this->client->request('DELETE', '/api/sessions/current');

        self::assertResponseStatusCodeSame(204);
        self::assertSame('', (string) $this->client->getResponse()->getContent());
        $cookie = $this->jwtCookie($this->client->getResponse());
        self::assertNotNull($cookie);
        self::assertTrue($cookie->isCleared());
        self::assertTrue($cookie->isHttpOnly());
        self::assertTrue($cookie->isSecure());
        self::assertSame('/', $cookie->getPath());
        self::assertSame(Cookie::SAMESITE_STRICT, $cookie->getSameSite());

        $this->client->request('GET', '/api/users/me');
        $this->assertErrorJson(401);
    }

    #[Test]
    public function signingOutWithoutASessionIs401(): void
    {
        $this->client->request('DELETE', '/api/sessions/current');

        $this->assertErrorJson(401);
        self::assertNull($this->jwtCookie($this->client->getResponse()));
    }

    #[Test]
    public function signingOutWithAnInvalidTokenIs401(): void
    {
        $this->useSessionToken('not.a.token');

        $this->client->request('DELETE', '/api/sessions/current');

        $this->assertErrorJson(401);
    }

    #[Test]
    public function aSecondSignOutIs401AndSigningInAgainWorks(): void
    {
        $this->signIn(self::EMAIL);
        $this->client->request('DELETE', '/api/sessions/current');
        self::assertResponseStatusCodeSame(204);

        $this->client->request('DELETE', '/api/sessions/current');
        $this->assertErrorJson(401);

        self::assertSame(204, $this->signIn(self::EMAIL)->getStatusCode());
        $this->client->request('GET', '/api/users/me');
        self::assertResponseIsSuccessful();
    }

    /**
     * @return iterable<string, array{0: string}>
     */
    public static function otherSessionsMethods(): iterable
    {
        yield 'GET' => ['GET'];
        yield 'PUT' => ['PUT'];
        yield 'DELETE' => ['DELETE'];
    }

    #[Test]
    #[DataProvider('otherSessionsMethods')]
    public function onlyPostSignsIn(string $method): void
    {
        $this->client->jsonRequest($method, '/api/sessions', ['email' => self::EMAIL, 'password' => self::PASSWORD]);

        $this->assertErrorJson(405);
        self::assertResponseHeaderSame('Allow', 'POST');
        self::assertNull($this->jwtCookie($this->client->getResponse()));
    }

    /**
     * @return iterable<string, array{0: string}>
     */
    public static function otherCurrentSessionMethods(): iterable
    {
        yield 'GET' => ['GET'];
        yield 'POST' => ['POST'];
    }

    #[Test]
    #[DataProvider('otherCurrentSessionMethods')]
    public function onlyDeleteSignsOut(string $method): void
    {
        $this->signIn(self::EMAIL);

        $this->client->request($method, '/api/sessions/current');

        $this->assertErrorJson(405);
        self::assertResponseHeaderSame('Allow', 'DELETE');
        self::assertNull($this->jwtCookie($this->client->getResponse()));
        $this->client->request('GET', '/api/users/me');
        self::assertResponseIsSuccessful();
    }
}
