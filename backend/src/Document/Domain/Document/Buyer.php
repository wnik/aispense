<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\BoundedText;
use App\Document\Domain\Vendor\Address;
use App\Document\Domain\Vendor\TaxId;

/**
 * The buyer named on an invoice. A buyer with no name, tax id or address is "no buyer".
 */
final readonly class Buyer
{
    public function __construct(
        public ?string $name = null,
        public ?string $taxId = null,
        public Address $address = new Address(),
    ) {
    }

    public static function fromInput(?string $name, ?string $taxId, Address $address): self
    {
        return new self(
            BoundedText::optional($name, 200, 'buyer.name'),
            TaxId::optional($taxId, 'buyer.taxId')?->value,
            $address,
        );
    }

    public function isEmpty(): bool
    {
        return null === $this->name && null === $this->taxId && $this->address->isEmpty();
    }
}
