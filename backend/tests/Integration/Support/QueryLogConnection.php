<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use Doctrine\DBAL\Driver\Middleware\AbstractConnectionMiddleware;
use Doctrine\DBAL\Driver\Result;
use Doctrine\DBAL\Driver\Statement;
use Override;

final class QueryLogConnection extends AbstractConnectionMiddleware
{
    #[Override]
    public function prepare(string $sql): Statement
    {
        return new QueryLogStatement(parent::prepare($sql), $sql);
    }

    #[Override]
    public function query(string $sql): Result
    {
        QueryLog::record($sql, []);

        return parent::query($sql);
    }

    #[Override]
    public function exec(string $sql): int|string
    {
        QueryLog::record($sql, []);

        return parent::exec($sql);
    }
}
