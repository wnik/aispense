<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Domain\Vendor\Vendor;
use App\Document\Domain\Vendor\VendorRepository;
use App\Shared\Domain\UuidFormat;
use Doctrine\ORM\EntityManagerInterface;
use RuntimeException;

final readonly class DoctrineVendorRepository implements VendorRepository
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private UniqueInsert $uniqueInsert,
    ) {
    }

    public function addOrFindExisting(Vendor $vendor): array
    {
        $existing = $this->findSame($vendor);
        if (null !== $existing) {
            return [$existing, false];
        }
        if ($this->uniqueInsert->add($vendor)) {
            return [$vendor, true];
        }

        // A concurrent request stored the same vendor first: its row is the one to use.
        return [$this->findSame($vendor) ?? throw new RuntimeException('The concurrently stored vendor is missing.'), false];
    }

    public function exists(string $id, int $ownerId): bool
    {
        if (!UuidFormat::isValid($id)) {
            return false;
        }

        return null !== $this->entityManager->getRepository(Vendor::class)
            ->findOneBy(['id' => $id, 'ownerId' => $ownerId]);
    }

    private function findSame(Vendor $vendor): ?Vendor
    {
        $criteria = null === $vendor->taxId()
            ? ['ownerId' => $vendor->ownerId(), 'untaxedNameKey' => $vendor->untaxedNameKey()]
            : ['ownerId' => $vendor->ownerId(), 'taxId' => $vendor->taxId()];

        return $this->entityManager->getRepository(Vendor::class)->findOneBy($criteria);
    }
}
