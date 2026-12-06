<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\CodedEnum;

/**
 * How the document was paid. Stored as TINYINT; numbers are never reused.
 */
enum PaymentMethod: int
{
    use CodedEnum;

    case Cash = 1;
    case Card = 2;
    case Transfer = 3;
    case Other = 4;

    public function code(): string
    {
        return strtolower($this->name);
    }
}
