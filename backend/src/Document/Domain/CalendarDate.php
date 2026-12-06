<?php

declare(strict_types=1);

namespace App\Document\Domain;

use App\Shared\Domain\ValidationFailed;
use DateTimeImmutable;
use DateTimeZone;

/**
 * The one parser of calendar dates (YYYY-MM-DD, a real day) given by a client.
 */
final class CalendarDate
{
    public const string FORMAT = 'Y-m-d';

    public static function optional(?string $value, string $field): ?DateTimeImmutable
    {
        return null === $value ? null : self::required($value, $field);
    }

    public static function required(string $value, string $field): DateTimeImmutable
    {
        if (1 !== preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $parts)
            || !checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
            throw ValidationFailed::forField($field, 'Use a date such as 2026-12-31.');
        }

        return new DateTimeImmutable($value.' 00:00:00', new DateTimeZone('UTC'));
    }

    public static function format(?DateTimeImmutable $date): ?string
    {
        return $date?->format(self::FORMAT);
    }
}
