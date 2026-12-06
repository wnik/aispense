<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

/**
 * A line item as given by a client or a later process, before validation.
 */
final readonly class ItemInput
{
    public function __construct(
        public string $description,
        public string $quantity,
        public ?string $unit,
        public ItemPriceInput $price,
        public ?string $categoryId,
    ) {
    }
}
