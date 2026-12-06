<?php

declare(strict_types=1);

namespace App\Document\Contract;

/**
 * The public read API of the documents context for later features (expense-insights): only
 * documents with complete details are expenses. A category scope is the category itself plus,
 * for a top-level category, all its subcategories; a category the owner cannot see is an empty
 * scope.
 */
interface ExpenseQuery
{
    public const int MAX_PAGE_SIZE = 100;

    /**
     * The owner's expenses, newest first, optionally only those whose main category is in the scope.
     */
    public function page(int $ownerId, ?string $categoryId, ?string $afterDocumentId, int $limit): ExpensePage;

    /**
     * The totals of the expenses whose main category is in the scope, one per currency.
     *
     * @return list<CurrencyTotal>
     */
    public function documentTotals(int $ownerId, string $categoryId): array;

    /**
     * The line totals of the items of expenses whose effective category (the item's own, else the
     * document's) is in the scope, one per currency.
     *
     * @return list<CurrencyTotal>
     */
    public function itemTotals(int $ownerId, string $categoryId): array;

    /**
     * For expenses whose main category is in the scope: the part of each total not covered by its
     * items (never below zero, also when the items exceed the total), one sum per currency.
     *
     * @return list<CurrencyTotal>
     */
    public function remainderTotals(int $ownerId, string $categoryId): array;
}
