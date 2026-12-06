<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Document\Domain\Money\Money;

/**
 * The largest discount or line total a line may carry: quantity × unit price, rounded half up to
 * the minor unit, in integer arithmetic (saturated at the largest amount).
 */
final class LineAmountBound
{
    public static function compute(Quantity $quantity, int $unitPriceMinor): int
    {
        $whole = intdiv($quantity->milli, 1000);
        $fraction = $quantity->milli % 1000;
        if ($whole > 0 && $unitPriceMinor > intdiv(Money::MAX_MINOR, $whole)) {
            return Money::MAX_MINOR;
        }

        return min(Money::MAX_MINOR, $whole * $unitPriceMinor + intdiv($fraction * $unitPriceMinor + 500, 1000));
    }
}
