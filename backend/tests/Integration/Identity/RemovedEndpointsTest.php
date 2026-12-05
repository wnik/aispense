<?php

declare(strict_types=1);

namespace App\Tests\Integration\Identity;

use App\Tests\Integration\ApiTestCase;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;

/**
 * The endpoints replaced by the REST resources no longer exist: POST /api/login_check,
 * GET /api/me and POST /api/logout answer 404 and change nothing.
 */
#[CoversNothing]
final class RemovedEndpointsTest extends ApiTestCase
{
    private const string EMAIL = 'anna@example.com';

    /**
     * @return iterable<string, array{0: string, 1: string}>
     */
    public static function removedEndpoints(): iterable
    {
        yield 'POST /api/login_check' => ['POST', '/api/login_check'];
        yield 'GET /api/me' => ['GET', '/api/me'];
        yield 'POST /api/logout' => ['POST', '/api/logout'];
    }

    #[Test]
    #[DataProvider('removedEndpoints')]
    public function withoutASessionTheyAre404(string $method, string $path): void
    {
        $this->createUser(self::EMAIL);

        $this->client->jsonRequest($method, $path, ['email' => self::EMAIL, 'password' => self::PASSWORD]);

        $this->assertErrorJson(404);
        self::assertFalse($this->client->getResponse()->headers->has('Set-Cookie'));
    }

    #[Test]
    #[DataProvider('removedEndpoints')]
    public function withASessionTheyAre404AndTheSessionStillWorks(string $method, string $path): void
    {
        $this->createUser(self::EMAIL);
        $this->signIn(self::EMAIL);

        $this->client->jsonRequest($method, $path, ['email' => self::EMAIL, 'password' => self::PASSWORD]);

        $this->assertErrorJson(404);
        self::assertFalse($this->client->getResponse()->headers->has('Set-Cookie'));
        $this->client->request('GET', '/api/users/me');
        self::assertResponseIsSuccessful();
    }
}
