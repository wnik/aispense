<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\DBAL\Tools\DsnParser;
use PHPUnit\Framework\Assert;

/**
 * A second MySQL session that plays a concurrent transaction: it takes row and gap locks with
 * locking reads only (SELECT ... FOR UPDATE) and never writes. Tests use it to hold client
 * processes at a chosen statement, so races happen in a known order instead of by chance.
 */
final readonly class DatabaseLock
{
    private const int POLL_MICROSECONDS = 20_000;
    private const int TIMEOUT_SECONDS = 20;

    private function __construct(private Connection $connection)
    {
    }

    public static function open(): self
    {
        $url = $_SERVER['DATABASE_URL'] ?? $_ENV['DATABASE_URL'] ?? null;
        Assert::assertIsString($url);

        return new self(DriverManager::getConnection((new DsnParser(['mysql' => 'pdo_mysql']))->parse($url)));
    }

    public function userId(string $email): int
    {
        $id = $this->connection->fetchOne('SELECT id FROM users WHERE email = ?', [$email]);
        Assert::assertIsNumeric($id);

        return (int) $id;
    }

    /**
     * Starts a transaction and runs a locking read, whose locks are held until release().
     *
     * @param list<mixed> $params
     */
    public function hold(string $sql, array $params): void
    {
        Assert::assertStringEndsWith('FOR UPDATE', $sql);
        $this->connection->beginTransaction();
        $this->connection->fetchAllAssociative($sql, $params);
    }

    /**
     * Waits until $count other sessions run a statement starting with $prefix (blocked on the
     * held locks) and returns their connection ids.
     *
     * @return list<int>
     */
    public function waitForBlocked(string $prefix, int $count): array
    {
        $deadline = microtime(true) + self::TIMEOUT_SECONDS;
        while (microtime(true) < $deadline) {
            $ids = $this->connection->fetchFirstColumn(
                'SELECT ID FROM information_schema.PROCESSLIST WHERE INFO LIKE ? AND ID <> CONNECTION_ID()',
                [$prefix.'%'],
            );
            if (\count($ids) >= $count) {
                return array_map(static fn (mixed $id): int => is_numeric($id) ? (int) $id : 0, $ids);
            }
            usleep(self::POLL_MICROSECONDS);
        }
        Assert::fail(\sprintf('Fewer than %d sessions reached "%s".', $count, $prefix));
    }

    /**
     * Ends another session, as a crashed PHP worker or a lost connection would.
     */
    public function kill(int $connectionId): void
    {
        $this->connection->executeStatement('KILL '.$connectionId);
    }

    public function release(): void
    {
        if ($this->connection->isTransactionActive()) {
            $this->connection->rollBack();
        }
        $this->connection->close();
    }
}
