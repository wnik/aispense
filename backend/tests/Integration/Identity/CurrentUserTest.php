<?php

declare(strict_types=1);

namespace App\Tests\Integration\Identity;

use App\Tests\Integration\ApiTestCase;
use Lexik\Bundle\JWTAuthenticationBundle\Encoder\JWTEncoderInterface;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;

/**
 * GET /api/users/me: the signed-in user, only with a valid session cookie.
 */
#[CoversNothing]
final class CurrentUserTest extends ApiTestCase
{
    private const string ANNA = 'anna@example.com';
    private const string BEN = 'ben@example.com';

    #[Test]
    public function theCookieReturnsExactlyTheSignedInUser(): void
    {
        $this->createUser(self::ANNA);
        $token = (string) $this->jwtCookie($this->signIn(self::ANNA))?->getValue();

        $this->client->request('GET', '/api/users/me');

        self::assertResponseIsSuccessful();
        self::assertResponseHeaderSame('Content-Type', 'application/json');
        $response = $this->client->getResponse();
        self::assertSame(['email' => self::ANNA, 'roles' => ['ROLE_USER']], $this->json($response));
        self::assertStringNotContainsString($token, (string) $response->getContent());
        self::assertStringNotContainsString($token, (string) $response->headers);
    }

    #[Test]
    public function eachCookieReturnsOnlyItsOwnUser(): void
    {
        $this->createUser(self::ANNA);
        $this->createUser(self::BEN);
        $annaToken = (string) $this->jwtCookie($this->signIn(self::ANNA))?->getValue();
        $benToken = (string) $this->jwtCookie($this->signIn(self::BEN))?->getValue();

        $this->useSessionToken($annaToken);
        $this->client->request('GET', '/api/users/me');
        self::assertSame(self::ANNA, $this->json($this->client->getResponse())['email'] ?? null);

        $this->useSessionToken($benToken);
        $this->client->request('GET', '/api/users/me');
        self::assertSame(self::BEN, $this->json($this->client->getResponse())['email'] ?? null);
    }

    #[Test]
    public function withoutACookieItIs401(): void
    {
        $this->client->request('GET', '/api/users/me');

        $this->assertErrorJson(401);
    }

    #[Test]
    public function aTamperedTokenIs401(): void
    {
        $this->createUser(self::ANNA);
        $token = (string) $this->jwtCookie($this->signIn(self::ANNA))?->getValue();
        $signatureStart = (int) strrpos($token, '.') + 1;
        $replacement = 'A' === $token[$signatureStart] ? 'B' : 'A';
        $this->useSessionToken(substr_replace($token, $replacement, $signatureStart, 1));

        $this->client->request('GET', '/api/users/me');

        $this->assertErrorJson(401);
    }

    #[Test]
    public function anExpiredTokenIs401(): void
    {
        $this->createUser(self::ANNA);
        $encoder = static::getContainer()->get(JWTEncoderInterface::class);
        self::assertInstanceOf(JWTEncoderInterface::class, $encoder);
        $this->useSessionToken($encoder->encode(['email' => self::ANNA, 'iat' => time() - 120, 'exp' => time() - 60]));

        $this->client->request('GET', '/api/users/me');

        $this->assertErrorJson(401);
    }

    #[Test]
    public function aValidTokenAsBearerHeaderIs401(): void
    {
        $this->createUser(self::ANNA);
        $token = (string) $this->jwtCookie($this->signIn(self::ANNA))?->getValue();
        $this->client->getCookieJar()->clear();

        $this->client->request('GET', '/api/users/me', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$token]);

        $this->assertErrorJson(401);
    }
}
