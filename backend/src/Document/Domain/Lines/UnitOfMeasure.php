<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Document\Domain\CodedEnum;

/**
 * The unit a line item is measured in. Stored as TINYINT; numbers are never reused.
 */
enum UnitOfMeasure: int
{
    use CodedEnum;

    case Pieces = 1;
    case Kilogram = 2;
    case Gram = 3;
    case Litre = 4;
    case Millilitre = 5;
    case KilowattHour = 6;
    case CubicMetre = 7;
    case Hour = 8;
    case Service = 9;
    case Other = 10;

    public function code(): string
    {
        return match ($this) {
            self::Pieces => 'pcs',
            self::Kilogram => 'kg',
            self::Gram => 'g',
            self::Litre => 'l',
            self::Millilitre => 'ml',
            self::KilowattHour => 'kWh',
            self::CubicMetre => 'm3',
            self::Hour => 'h',
            self::Service => 'service',
            self::Other => 'other',
        };
    }
}
