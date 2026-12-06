<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Clock;

use App\Document\Domain\Clock;
use DateTimeImmutable;
use DateTimeZone;

/**
 * The wall clock in UTC; "today" is the calendar day in the business time zone, at UTC midnight
 * like every calendar date of the domain.
 */
final readonly class SystemClock implements Clock
{
    public function __construct(private string $businessTimezone)
    {
    }

    public function now(): DateTimeImmutable
    {
        return new DateTimeImmutable('now', new DateTimeZone('UTC'));
    }

    public function today(): DateTimeImmutable
    {
        $day = $this->now()->setTimezone(new DateTimeZone($this->businessTimezone))->format('Y-m-d');

        return new DateTimeImmutable($day.' 00:00:00', new DateTimeZone('UTC'));
    }
}
