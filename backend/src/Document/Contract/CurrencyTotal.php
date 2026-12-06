<?php

declare(strict_types=1);

namespace App\Document\Contract;

/**
 * An amount in the minor units of one currency; amounts of different currencies are never added.
 */
final readonly class CurrencyTotal
{
    public function __construct(
        public string $currency,
        public int $amountMinor,
    ) {
    }
}
