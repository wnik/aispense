<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

/**
 * The amounts of one line item, in minor units of the document currency.
 */
final readonly class LineAmounts
{
    public function __construct(
        public int $unitPriceMinor,
        public int $discountMinor,
        public int $lineTotalMinor,
    ) {
    }
}
