<?php

declare(strict_types=1);

namespace App\Document\Contract;

/**
 * The main category of an expense and, for a subcategory, its top-level category.
 */
final readonly class ExpenseCategory
{
    public function __construct(
        public string $id,
        public string $name,
        public ?string $parentId,
        public ?string $parentName,
    ) {
    }
}
