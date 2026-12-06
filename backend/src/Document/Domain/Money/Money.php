<?php

declare(strict_types=1);

namespace App\Document\Domain\Money;

use App\Shared\Domain\ValidationFailed;

/**
 * An amount in the minor units of its currency. Converted from and to decimal strings with
 * integer arithmetic only: no float anywhere.
 */
final readonly class Money
{
    public const int MAX_MINOR = 999_999_999_999;

    private function __construct(
        public int $minor,
        public Currency $currency,
    ) {
    }

    /**
     * A total that must be greater than zero (a document amount).
     */
    public static function positive(string $decimal, Currency $currency, string $field): self
    {
        $money = self::fromDecimal($decimal, $currency, $field);
        if (0 === $money->minor) {
            throw ValidationFailed::forField($field, 'Must be greater than 0.');
        }

        return $money;
    }

    /**
     * An amount that may be zero (item prices, discounts, VAT figures).
     */
    public static function fromDecimal(string $decimal, Currency $currency, string $field): self
    {
        if (1 !== preg_match('/^(\d{1,13})(?:\.(\d{1,3}))?$/D', $decimal, $parts)) {
            throw ValidationFailed::forField($field, 'Use a decimal number such as 123.45.');
        }
        $fraction = $parts[2] ?? '';
        if (\strlen($fraction) > $currency->minorDigits) {
            throw ValidationFailed::forField($field, \sprintf('Use at most %d decimal places for %s.', $currency->minorDigits, $currency->code));
        }
        $digits = ltrim($parts[1].str_pad($fraction, $currency->minorDigits, '0'), '0');
        if (\strlen($digits) > 12) {
            throw ValidationFailed::forField($field, 'The amount is too large.');
        }

        return new self((int) $digits, $currency);
    }

    public static function ofMinor(int $minor, Currency $currency): self
    {
        return new self($minor, $currency);
    }

    public static function format(int $minor, int $minorDigits): string
    {
        if (0 === $minorDigits) {
            return (string) $minor;
        }
        $digits = str_pad((string) $minor, $minorDigits + 1, '0', \STR_PAD_LEFT);

        return substr($digits, 0, -$minorDigits).'.'.substr($digits, -$minorDigits);
    }

    public function toDecimal(): string
    {
        return self::format($this->minor, $this->currency->minorDigits);
    }
}
