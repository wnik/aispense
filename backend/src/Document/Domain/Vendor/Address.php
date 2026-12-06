<?php

declare(strict_types=1);

namespace App\Document\Domain\Vendor;

use App\Document\Domain\BoundedText;
use App\Shared\Domain\ValidationFailed;

/**
 * A postal address; every part is optional. All parts empty means "no address".
 */
final readonly class Address
{
    public function __construct(
        public ?string $street = null,
        public ?string $postalCode = null,
        public ?string $city = null,
        public ?string $country = null,
    ) {
    }

    /**
     * @param string $field the JSON path of the address, used in violations
     */
    public static function fromInput(?string $street, ?string $postalCode, ?string $city, ?string $country, string $field): self
    {
        $country = BoundedText::optional($country, 2, $field.'.country');
        if (null !== $country && 1 !== preg_match('/^[A-Z]{2}$/D', $country)) {
            throw ValidationFailed::forField($field.'.country', 'Use a two-letter country code such as PL.');
        }

        return new self(
            BoundedText::optional($street, 200, $field.'.street'),
            BoundedText::optional($postalCode, 16, $field.'.postalCode'),
            BoundedText::optional($city, 100, $field.'.city'),
            $country,
        );
    }

    public function isEmpty(): bool
    {
        return null === $this->street && null === $this->postalCode && null === $this->city && null === $this->country;
    }
}
