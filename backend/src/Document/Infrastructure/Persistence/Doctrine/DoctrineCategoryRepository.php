<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Domain\Category\Category;
use App\Document\Domain\Category\CategoryRepository;
use App\Shared\Domain\UuidFormat;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\ParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

final readonly class DoctrineCategoryRepository implements CategoryRepository
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private UniqueInsert $uniqueInsert,
    ) {
    }

    public function findVisible(string $id, int $ownerId): ?Category
    {
        if (!UuidFormat::isValid($id)) {
            return null;
        }
        $category = $this->entityManager->find(Category::class, $id);

        return null !== $category && ($category->isSystem() || $category->ownerId() === $ownerId) ? $category : null;
    }

    public function countVisible(array $ids, int $ownerId): int
    {
        $ids = array_values(array_unique($ids));
        if ([] === $ids) {
            return 0;
        }
        foreach ($ids as $id) {
            if (!UuidFormat::isValid($id)) {
                return 0;
            }
        }

        $count = $this->entityManager->getConnection()->fetchOne(
            'SELECT COUNT(*) FROM categories WHERE id IN (?) AND (owner_id = ? OR owner_id IS NULL)',
            [array_map(static fn (string $id): string => Uuid::fromString($id)->toBinary(), $ids), $ownerId],
            [ArrayParameterType::BINARY, ParameterType::INTEGER],
        );

        return is_numeric($count) ? (int) $count : 0;
    }

    public function ownCount(int $ownerId): int
    {
        $count = $this->entityManager->getConnection()->fetchOne(
            'SELECT COUNT(*) FROM categories WHERE owner_id = ?',
            [$ownerId],
            [ParameterType::INTEGER],
        );

        return is_numeric($count) ? (int) $count : 0;
    }

    public function findVisibleNamed(int $ownerId, string $siblingScope, string $name): ?Category
    {
        // The column collation (utf8mb4_0900_ai_ci) makes the name comparison case- and accent-insensitive.
        $result = $this->entityManager->createQueryBuilder()
            ->select('category')
            ->from(Category::class, 'category')
            ->where('category.siblingScope = :scope')
            ->andWhere('category.name = :name')
            ->andWhere('category.ownerId = :owner OR category.ownerId IS NULL')
            ->orderBy('category.ownerId', 'ASC')
            ->setParameter('scope', $siblingScope, 'uuid_binary')
            ->setParameter('name', $name)
            ->setParameter('owner', $ownerId)
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();

        return $result instanceof Category ? $result : null;
    }

    public function add(Category $category): bool
    {
        return $this->uniqueInsert->add($category);
    }
}
