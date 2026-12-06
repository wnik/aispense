<?php

declare(strict_types=1);

namespace App\Document\Application;

/**
 * Read port: the owner's vendors by name prefix, in keyset pages ordered by name key and id.
 *
 * @phpstan-type VendorEntry array{id: string, name: string, taxId: string|null, nameKey: string}
 */
interface VendorSearch
{
    /**
     * @param array{nameKey: string, id: string}|null $after the last entry of the previous page
     *
     * @return list<VendorEntry>
     */
    public function page(int $ownerId, ?string $nameKeyPrefix, ?array $after, int $limit): array;
}
