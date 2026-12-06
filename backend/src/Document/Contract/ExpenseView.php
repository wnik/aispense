<?php

declare(strict_types=1);

namespace App\Document\Contract;

/**
 * One expense: a document whose details are complete.
 */
final readonly class ExpenseView
{
    public function __construct(
        public string $documentId,
        public string $expenseDate,
        public CurrencyTotal $amount,
        public ExpenseCategory $category,
        public ExpenseVendor $vendor,
    ) {
    }
}
