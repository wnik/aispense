<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Domain\Document\Document;
use App\Document\Domain\Document\DocumentRepository;
use App\Shared\Domain\UuidFormat;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

final readonly class DoctrineDocumentRepository implements DocumentRepository
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private UniqueInsert $uniqueInsert,
    ) {
    }

    public function add(Document $document): bool
    {
        return $this->uniqueInsert->add($document);
    }

    public function findOwned(string $id, int $ownerId): ?Document
    {
        return $this->owned($this->find($id, null), $ownerId);
    }

    public function lockOwned(string $id, int $ownerId): ?Document
    {
        return $this->owned($this->find($id, LockMode::PESSIMISTIC_WRITE), $ownerId);
    }

    public function findByIdempotencyKey(int $ownerId, string $idempotencyKey): ?Document
    {
        return $this->entityManager->getRepository(Document::class)
            ->findOneBy(['ownerId' => $ownerId, 'idempotencyKey' => $idempotencyKey]);
    }

    public function save(Document $document): void
    {
        $this->entityManager->persist($document);
        $this->entityManager->flush();
    }

    public function remove(Document $document): void
    {
        $this->entityManager->remove($document);
        $this->entityManager->flush();
    }

    public function existingIds(array $ids): array
    {
        $binaryIds = array_map(
            static fn (string $id): string => Uuid::fromString($id)->toBinary(),
            array_values(array_filter($ids, UuidFormat::isValid(...))),
        );
        if ([] === $binaryIds) {
            return [];
        }
        $found = $this->entityManager->getConnection()->fetchFirstColumn(
            'SELECT id FROM documents WHERE id IN (?)',
            [$binaryIds],
            [ArrayParameterType::BINARY],
        );

        return array_map(
            static fn (string $binaryId): string => Uuid::fromBinary($binaryId)->toRfc4122(),
            array_values(array_filter($found, \is_string(...))),
        );
    }

    private function find(string $id, ?LockMode $lockMode): ?Document
    {
        if (!UuidFormat::isValid($id)) {
            return null;
        }

        return $this->entityManager->find(Document::class, $id, $lockMode);
    }

    /**
     * Another owner's document is reported exactly like a missing one.
     */
    private function owned(?Document $document, int $ownerId): ?Document
    {
        return $document?->ownerId() === $ownerId ? $document : null;
    }
}
