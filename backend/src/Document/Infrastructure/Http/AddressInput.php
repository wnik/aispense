<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Domain\Vendor\Address;
use App\Shared\Infrastructure\Http\JsonObject;

/**
 * Reads an Address JSON object; an absent or null object is "no address".
 */
final class AddressInput
{
    public static function fromJson(?JsonObject $address, string $field): Address
    {
        if (null === $address) {
            return new Address();
        }

        return Address::fromInput(
            $address->optionalString('street'),
            $address->optionalString('postalCode'),
            $address->optionalString('city'),
            $address->optionalString('country'),
            $field,
        );
    }
}
