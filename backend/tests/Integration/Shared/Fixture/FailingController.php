<?php

declare(strict_types=1);

namespace App\Tests\Integration\Shared\Fixture;

use RuntimeException;

/**
 * Test-only endpoint (routes.yaml, when@test) that fails with a message the API must not reveal.
 */
final class FailingController
{
    public function __invoke(): never
    {
        throw new RuntimeException('secret detail: database password is hunter2');
    }
}
