<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\CodedEnum;

/**
 * What the paper is. Stored as TINYINT; numbers are never reused.
 */
enum DocumentKind: int
{
    use CodedEnum;

    case Receipt = 1;
    case Invoice = 2;
    case Bill = 3;

    public function code(): string
    {
        return strtolower($this->name);
    }
}
