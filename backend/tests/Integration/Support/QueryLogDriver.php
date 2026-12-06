<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use Doctrine\DBAL\Driver\Connection;
use Doctrine\DBAL\Driver\Middleware\AbstractDriverMiddleware;
use Override;
use SensitiveParameter;

final class QueryLogDriver extends AbstractDriverMiddleware
{
    #[Override]
    public function connect(#[SensitiveParameter] array $params): Connection
    {
        return new QueryLogConnection(parent::connect($params));
    }
}
