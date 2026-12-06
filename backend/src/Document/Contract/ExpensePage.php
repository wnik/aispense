<?php

declare(strict_types=1);

namespace App\Document\Contract;

final readonly class ExpensePage
{
    /**
     * @param list<ExpenseView> $items
     * @param string|null       $nextAfter the document id to pass as $afterDocumentId for the next page
     */
    public function __construct(
        public array $items,
        public ?string $nextAfter,
    ) {
    }
}
