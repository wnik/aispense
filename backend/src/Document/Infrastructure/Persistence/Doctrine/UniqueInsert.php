<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;

/**
 * Inserts a new entity and lets a unique key decide races: when a concurrent request stored the
 * same natural key first, the insert reports false instead of failing.
 */
final readonly class UniqueInsert
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ManagerRegistry $registry,
    ) {
    }

    public function add(object $entity): bool
    {
        $this->entityManager->persist($entity);
        try {
            $this->entityManager->flush();
        } catch (UniqueConstraintViolationException) {
            // A failed flush closes the entity manager; later work in this request needs a new one.
            $this->registry->resetManager();

            return false;
        }

        return true;
    }
}
