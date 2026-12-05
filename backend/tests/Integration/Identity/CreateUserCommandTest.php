<?php

declare(strict_types=1);

namespace App\Tests\Integration\Identity;

use App\Tests\Integration\ApiTestCase;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;

/**
 * bin/console app:users:create against the real database; a created user can sign in.
 */
#[CoversNothing]
final class CreateUserCommandTest extends ApiTestCase
{
    #[Test]
    public function aCreatedUserCanSignIn(): void
    {
        $tester = $this->runCreateUser('anna@example.com', self::PASSWORD);

        self::assertSame(0, $tester->getStatusCode());
        self::assertStringContainsString('Created user anna@example.com.', $tester->getDisplay());
        self::assertStringNotContainsString(self::PASSWORD, $tester->getDisplay());
        self::assertSame(204, $this->signIn('anna@example.com')->getStatusCode());
    }

    #[Test]
    public function anExistingEmailIsRejected(): void
    {
        $this->createUser('anna@example.com');

        $tester = $this->runCreateUser('anna@example.com', 'another password');

        self::assertSame(1, $tester->getStatusCode());
        self::assertStringContainsString('already exists', $tester->getDisplay());
        self::assertSame(401, $this->signIn('anna@example.com', 'another password')->getStatusCode());
    }

    /**
     * @return iterable<string, array{string, string, string}>
     */
    public static function invalidInput(): iterable
    {
        yield 'invalid e-mail' => ['not-an-email', self::PASSWORD, 'The email address is not valid.'];
        yield 'short password' => ['anna@example.com', 'short', 'at least 8 characters'];
        yield 'empty password' => ['anna@example.com', '', 'at least 8 characters'];
    }

    #[Test]
    #[DataProvider('invalidInput')]
    public function invalidInputCreatesNoUser(string $email, string $password, string $error): void
    {
        $tester = $this->runCreateUser($email, $password);

        self::assertSame(1, $tester->getStatusCode());
        self::assertStringContainsString($error, $tester->getDisplay());
        self::assertSame(401, $this->signIn($email, $password)->getStatusCode());
    }
}
