<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

/**
 * One row of the VAT breakdown as given by a client, before validation.
 */
final readonly class VatLineInput
{
    public function __construct(
        public string $rate,
        public string $net,
        public string $vat,
        public string $gross,
    ) {
    }
}
