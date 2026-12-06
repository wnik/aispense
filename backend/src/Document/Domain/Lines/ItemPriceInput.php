<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

/**
 * The price part of a line item before validation: decimal strings in the document currency and
 * the VAT rate code. An absent discount means none.
 */
final readonly class ItemPriceInput
{
    public function __construct(
        public string $unitPrice,
        public ?string $discount,
        public string $lineTotal,
        public ?string $vatRate,
    ) {
    }
}
