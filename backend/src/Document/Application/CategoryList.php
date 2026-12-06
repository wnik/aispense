<?php

declare(strict_types=1);

namespace App\Document\Application;

/**
 * Read port: the categories an owner sees, system ones first in seed order (parents before
 * children), then the owner's own by name.
 */
interface CategoryList
{
    /**
     * @return list<array{id: string, name: string, parentId: string|null, system: bool}>
     */
    public function visible(int $ownerId): array;
}
