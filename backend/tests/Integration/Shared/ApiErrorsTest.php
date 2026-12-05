<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared;

use App\Tests\Integration\ApiTestCase;
use App\Tests\Integration\Support\RecordingLogger;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use RuntimeException;

/**
 * Every error under /api is JSON {"code", "message"} with the right status, and a server
 * error reveals nothing about its cause: neither in the response nor in the log.
 */
#[CoversNothing]
final class ApiErrorsTest extends ApiTestCase
{
    #[Test]
    public function anUnknownRouteIs404Json(): void
    {
        $this->client->request('GET', '/api/no-such-route');

        self::assertResponseStatusCodeSame(404);
        self::assertResponseHeaderSame('Content-Type', 'application/json');
        self::assertSame(['code' => 404, 'message' => 'Not Found'], $this->json($this->client->getResponse()));
    }

    #[Test]
    public function aWrongMethodIs405JsonWithTheAllowedMethods(): void
    {
        $this->client->request('DELETE', '/api/users/me');

        self::assertResponseStatusCodeSame(405);
        self::assertResponseHeaderSame('Allow', 'GET');
        self::assertSame(['code' => 405, 'message' => 'Method Not Allowed'], $this->json($this->client->getResponse()));
    }

    #[Test]
    public function aServerErrorIs500JsonWithoutDetails(): void
    {
        $this->createUser('anna@example.com');
        $this->signIn('anna@example.com');

        $this->client->request('GET', '/api/test/failure');

        self::assertResponseStatusCodeSame(500);
        $body = (string) $this->client->getResponse()->getContent();
        self::assertSame(['code' => 500, 'message' => 'Internal Server Error'], $this->json($this->client->getResponse()));
        self::assertStringNotContainsString('secret', $body);

        $logger = static::getContainer()->get('logger');
        self::assertInstanceOf(RecordingLogger::class, $logger);
        $errors = $logger->records('error');
        self::assertCount(1, $errors);
        self::assertSame('Unhandled exception in API request.', $errors[0]['message']);
        self::assertSame(['exception_class' => RuntimeException::class, 'path' => '/api/test/failure'], $errors[0]['context']);
    }
}
