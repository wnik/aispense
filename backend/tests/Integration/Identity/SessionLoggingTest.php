<?php

declare(strict_types=1);

namespace App\Tests\Integration\Identity;

use App\Tests\Integration\ApiTestCase;
use App\Tests\Integration\Support\RecordingLogger;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use Psr\Log\LogLevel;

/**
 * Signing in, the user resource, signing out and a server error leave no password, token,
 * cookie or email in any log record at warning level or above.
 */
#[CoversNothing]
final class SessionLoggingTest extends ApiTestCase
{
    private const string EMAIL = 'anna@example.com';
    private const array REPORTED_LEVELS = [
        LogLevel::WARNING, LogLevel::ERROR, LogLevel::CRITICAL, LogLevel::ALERT, LogLevel::EMERGENCY,
    ];

    #[Test]
    public function noSecretOrPersonalDataIsLogged(): void
    {
        // One kernel for all requests, so the recording logger sees every record.
        $this->client->disableReboot();
        $this->createUser(self::EMAIL);

        $this->signIn(self::EMAIL, 'wrong password');
        $this->client->request('POST', '/api/sessions', server: ['CONTENT_TYPE' => 'application/json'], content: '{"email": "'.self::EMAIL.'", ');
        $token = (string) $this->jwtCookie($this->signIn(self::EMAIL))?->getValue();
        $this->client->request('GET', '/api/users/me');
        $this->client->request('GET', '/api/test/failure');
        self::assertResponseStatusCodeSame(500);
        $this->client->request('DELETE', '/api/sessions/current');
        self::assertResponseStatusCodeSame(204);

        $logged = json_encode($this->reportedRecords(), \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_SLASHES);
        self::assertNotSame('', $token);
        foreach ([self::PASSWORD, 'wrong password', $token, self::JWT_COOKIE, self::EMAIL] as $secret) {
            self::assertStringNotContainsString($secret, $logged);
        }
    }

    /**
     * @return list<array{level: string, message: string, context: array<mixed>}>
     */
    private function reportedRecords(): array
    {
        $logger = static::getContainer()->get('logger');
        self::assertInstanceOf(RecordingLogger::class, $logger);
        $records = [];
        foreach (self::REPORTED_LEVELS as $level) {
            $records = [...$records, ...$logger->records($level)];
        }
        self::assertNotSame([], $records, 'The 500 must be logged, or the logger is not the one the requests used.');

        return $records;
    }
}
