<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Category\Category;
use App\Document\Domain\Category\CategoryCatalog;
use App\Document\Domain\Category\CategoryName;
use App\Document\Domain\Category\CategoryNotFound;
use App\Document\Domain\Category\CategoryRepository;
use App\Document\Domain\Clock;
use App\Document\Domain\IdGenerator;
use App\Shared\Domain\UuidFormat;
use Psr\Log\LoggerInterface;
use RuntimeException;

/**
 * Adds an own category at the top level or under a visible top-level category; the same name in
 * the same place returns the existing own category instead of a second one.
 */
final readonly class CreateCategory
{
    public function __construct(
        private CategoryRepository $categories,
        private IdGenerator $ids,
        private Clock $clock,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @return array{Category, bool} the category and whether it was created now
     */
    public function create(int $ownerId, string $name, ?string $parentId): array
    {
        $categoryName = CategoryName::fromInput($name);
        $parent = null === $parentId ? null : $this->visibleParent($parentId, $ownerId);
        $scope = $parent?->categoryId() ?? Category::TOP_LEVEL_SCOPE;
        $existing = CategoryCatalog::existingOrNull(
            $this->categories->findVisibleNamed($ownerId, $scope, $categoryName->value),
            $this->categories->ownCount($ownerId),
        );
        [$category, $created] = null === $existing
            ? $this->add(Category::own($this->ids->next(), $ownerId, $categoryName, $parent, $this->clock->now()), $ownerId, $scope)
            : [$existing, false];
        $this->logger->info('category.resolved', [
            'categoryId' => $category->categoryId(),
            'ownerId' => $ownerId,
            'outcome' => $created ? 'created' : 'existing',
        ]);

        return [$category, $created];
    }

    private function visibleParent(string $parentId, int $ownerId): Category
    {
        return $this->categories->findVisible(UuidFormat::canonical($parentId, 'parentId'), $ownerId)
            ?? throw new CategoryNotFound();
    }

    /**
     * @return array{Category, bool}
     */
    private function add(Category $category, int $ownerId, string $scope): array
    {
        if ($this->categories->add($category)) {
            return [$category, true];
        }
        $winner = $this->categories->findVisibleNamed($ownerId, $scope, $category->name())
            ?? throw new RuntimeException('The category stored under the same name is missing.');

        return [CategoryCatalog::existingOrNull($winner, 0) ?? $winner, false];
    }
}
