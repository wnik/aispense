<?php

declare(strict_types=1);

namespace App\Document\Domain\Category;

/**
 * Port: categories visible to an owner are the system ones and the owner's own.
 */
interface CategoryRepository
{
    public function findVisible(string $id, int $ownerId): ?Category;

    /**
     * How many of these ids (distinct) are visible to the owner.
     *
     * @param list<string> $ids
     */
    public function countVisible(array $ids, int $ownerId): int;

    public function ownCount(int $ownerId): int;

    /**
     * A visible category with this name (case- and accent-insensitive) in this sibling scope.
     */
    public function findVisibleNamed(int $ownerId, string $siblingScope, string $name): ?Category;

    /**
     * Stores a new category; false when a visible one with the same name in the same scope won.
     */
    public function add(Category $category): bool;
}
