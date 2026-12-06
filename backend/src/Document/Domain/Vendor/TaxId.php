<?php

declare(strict_types=1);

namespace App\Document\Domain\Vendor;

use App\Shared\Domain\ValidationFailed;

/**
 * A tax identification number. A Polish NIP (10 digits, optional "PL" prefix, dashes and spaces
 * ignored) must pass its checksum; other numbers are kept as letters and digits.
 */
final readonly class TaxId
{
    private const array NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];

    private function __construct(public string $value)
    {
    }

    public static function optional(?string $input, string $field): ?self
    {
        if (null === $input || '' === trim($input)) {
            return null;
        }
        $compact = strtoupper((string) preg_replace('/[\s-]+/u', '', $input));
        if (1 === preg_match('/^PL(\d{10})$/D', $compact, $match)) {
            $compact = $match[1];
        }
        if (1 !== preg_match('/^[A-Z0-9]{1,32}$/D', $compact)) {
            throw ValidationFailed::forField($field, 'Use letters and digits only, at most 32.');
        }
        if (1 === preg_match('/^\d{10}$/D', $compact) && !self::isValidNip($compact)) {
            throw ValidationFailed::forField($field, 'This NIP has a wrong check digit.');
        }

        return new self($compact);
    }

    private static function isValidNip(string $digits): bool
    {
        $sum = 0;
        foreach (self::NIP_WEIGHTS as $index => $weight) {
            $sum += $weight * (int) $digits[$index];
        }

        return $sum % 11 === (int) $digits[9];
    }
}
