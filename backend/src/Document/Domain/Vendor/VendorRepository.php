<?php

declare(strict_types=1);

namespace App\Document\Domain\Vendor;

/**
 * Port: the vendors of an owner.
 */
interface VendorRepository
{
    /**
     * Stores the vendor unless one with the same tax id (or, without a tax id, the same name key)
     * exists, and returns the stored one together with whether it was created now.
     *
     * @return array{Vendor, bool}
     */
    public function addOrFindExisting(Vendor $vendor): array;

    public function exists(string $id, int $ownerId): bool;
}
