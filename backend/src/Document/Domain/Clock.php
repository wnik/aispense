<?php

declare(strict_types=1);

namespace App\Document\Domain;

use DateTimeImmutable;

/**
 * Port: the current time, and today's date in the business time zone.
 */
interface Clock
{
    public function now(): DateTimeImmutable;

    public function today(): DateTimeImmutable;
}
