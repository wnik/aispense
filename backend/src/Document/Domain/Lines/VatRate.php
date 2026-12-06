<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Document\Domain\CodedEnum;

/**
 * Polish VAT rates as data: 23, 8, 5 and 0 percent, exempt (zw) and not subject (np).
 * Stored as TINYINT; numbers are never reused.
 */
enum VatRate: int
{
    use CodedEnum;

    case Standard23 = 1;
    case Reduced8 = 2;
    case Reduced5 = 3;
    case Zero = 4;
    case Exempt = 5;
    case NotSubject = 6;

    public function code(): string
    {
        return match ($this) {
            self::Standard23 => '23',
            self::Reduced8 => '8',
            self::Reduced5 => '5',
            self::Zero => '0',
            self::Exempt => 'zw',
            self::NotSubject => 'np',
        };
    }
}
