<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared;

use App\Tests\Integration\ApiTestCase;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\ApplicationTester;

/**
 * The test database is built only by the migrations (tests/bootstrap.php), so these checks
 * prove that the migrations produce exactly the schema the entity mapping expects.
 */
#[CoversNothing]
final class DatabaseSchemaTest extends ApiTestCase
{
    #[Test]
    public function theMigrationsMatchTheEntityMapping(): void
    {
        $tester = $this->console('doctrine:schema:validate');

        self::assertSame(0, $tester->getStatusCode(), $tester->getDisplay());
    }

    #[Test]
    public function everyMigrationHasBeenApplied(): void
    {
        $tester = $this->console('doctrine:migrations:up-to-date');

        self::assertSame(0, $tester->getStatusCode(), $tester->getDisplay());
    }

    /**
     * Runs the command the way bin/console does (with console events, which the migrations
     * bundle needs to hide its own version table from the schema check).
     */
    private function console(string $command): ApplicationTester
    {
        $application = new Application($this->client->getKernel());
        $application->setAutoExit(false);
        $tester = new ApplicationTester($application);
        $tester->run(['command' => $command]);

        return $tester;
    }
}
