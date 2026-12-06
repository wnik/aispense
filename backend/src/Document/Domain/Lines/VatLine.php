<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Document\Domain\Money\Currency;
use App\Document\Domain\Money\Money;

/**
 * One rate of the VAT breakdown: net, VAT and gross in minor units. Totals stay authoritative,
 * so the breakdown is not reconciled with them.
 */
final readonly class VatLine
{
    private function __construct(
        public string $id,
        public int $position,
        public VatRate $rate,
        public int $netMinor,
        public int $vatMinor,
        public int $grossMinor,
    ) {
    }

    public static function parse(string $id, int $position, VatLineInput $input, Currency $currency, string $field): self
    {
        return new self(
            $id,
            $position,
            VatRate::fromCode($input->rate, $field.'.rate'),
            Money::fromDecimal($input->net, $currency, $field.'.net')->minor,
            Money::fromDecimal($input->vat, $currency, $field.'.vat')->minor,
            Money::fromDecimal($input->gross, $currency, $field.'.gross')->minor,
        );
    }
}
