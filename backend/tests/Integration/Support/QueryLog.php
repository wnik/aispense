<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use Doctrine\DBAL\Driver;
use Doctrine\DBAL\Driver\Middleware;

/**
 * A DBAL middleware of the test environment (config/services.yaml, when@test) that records every
 * statement the application sends to MySQL, with its bound values, so tests can count queries per
 * request and EXPLAIN them. The log is static: the kernel is rebooted between test requests.
 */
final class QueryLog implements Middleware
{
    /** @var list<array{sql: string, params: array<int|string, mixed>}> */
    private static array $statements = [];

    public function wrap(Driver $driver): Driver
    {
        return new QueryLogDriver($driver);
    }

    public static function reset(): void
    {
        self::$statements = [];
    }

    /**
     * @param array<int|string, mixed> $params
     */
    public static function record(string $sql, array $params): void
    {
        self::$statements[] = ['sql' => $sql, 'params' => $params];
    }

    /**
     * The data queries recorded since the last reset (savepoints and transaction control left out).
     *
     * @return list<array{sql: string, params: array<int|string, mixed>}>
     */
    public static function statements(): array
    {
        return array_values(array_filter(
            self::$statements,
            static fn (array $statement): bool => 1 !== preg_match('/^\s*(SAVEPOINT|RELEASE|ROLLBACK|START|COMMIT|SET )/i', $statement['sql']),
        ));
    }
}
