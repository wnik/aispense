<?php

declare(strict_types=1);

namespace App\Document\Domain\Category;

use App\Shared\Domain\ValidationFailed;

/**
 * The rules for a user's own categories: at most MAX_OWN per user, no name repeated among
 * siblings, and no own name that repeats a system name in the same scope.
 */
final class CategoryCatalog
{
    public const int MAX_OWN = 200;

    /**
     * The existing own category with this name in the scope, or null when a new one may be added.
     */
    public static function existingOrNull(?Category $sameName, int $ownCount): ?Category
    {
        if (null !== $sameName && $sameName->isSystem()) {
            throw ValidationFailed::forField('name', 'A system category with this name already exists here.');
        }
        if (null !== $sameName) {
            return $sameName;
        }
        if ($ownCount >= self::MAX_OWN) {
            throw ValidationFailed::forField('name', \sprintf('You can have at most %d own categories.', self::MAX_OWN));
        }

        return null;
    }
}
