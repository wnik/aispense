<?php

declare(strict_types=1);

namespace App\Document\Contract;

final readonly class ExpenseVendor
{
    public function __construct(
        public string $id,
        public string $name,
    ) {
    }
}
