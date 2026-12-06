<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Shared\Domain\ValidationFailed;

/**
 * An exact quantity greater than zero with up to three fraction digits, kept in thousandths.
 */
final readonly class Quantity
{
    private function __construct(
        public int $milli,
    ) {
    }

    public static function fromDecimal(string $decimal, string $field): self
    {
        if (1 !== preg_match('/^(\d{1,9})(?:\.(\d{1,3}))?$/D', $decimal, $parts)) {
            throw ValidationFailed::forField($field, 'Use a number with at most 3 decimal places, such as 1.5.');
        }
        $milli = (int) ($parts[1].str_pad($parts[2] ?? '', 3, '0'));
        if (0 === $milli) {
            throw ValidationFailed::forField($field, 'Must be greater than 0.');
        }

        return new self($milli);
    }

    public static function format(int $milli): string
    {
        $whole = intdiv($milli, 1000);
        $fraction = rtrim(str_pad((string) ($milli % 1000), 3, '0', \STR_PAD_LEFT), '0');

        return '' === $fraction ? (string) $whole : $whole.'.'.$fraction;
    }
}
