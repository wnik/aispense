<?php

declare(strict_types=1);

namespace App\Document\Domain\Vendor;

use App\Document\Domain\BoundedText;

/**
 * A validated vendor as the user entered it, before it is matched to an existing vendor or stored.
 */
final readonly class VendorDraft
{
    public function __construct(
        public string $name,
        public ?TaxId $taxId,
        public Address $address,
    ) {
    }

    public static function fromInput(string $name, ?string $taxId, Address $address): self
    {
        return new self(BoundedText::required($name, 200, 'name'), TaxId::optional($taxId, 'taxId'), $address);
    }

    public function nameKey(): string
    {
        return Vendor::nameKeyOf($this->name);
    }
}
