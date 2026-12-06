<?php

declare(strict_types=1);

namespace App\Document\Domain\Category;

use App\Shared\Domain\ValidationFailed;
use DateTimeImmutable;

/**
 * A spending category: a system one (no owner) or a user's own. Exactly two levels: a top-level
 * category or a subcategory of a top-level one. Names are unique among siblings of one owner.
 */
final class Category
{
    public const string TOP_LEVEL_SCOPE = '00000000-0000-0000-0000-000000000000';

    private readonly string $siblingScope;

    private function __construct(
        private readonly string $id,
        private readonly ?int $ownerId,
        private readonly ?string $parentId,
        private readonly string $name,
        private readonly DateTimeImmutable $createdAt,
    ) {
        $this->siblingScope = $parentId ?? self::TOP_LEVEL_SCOPE;
    }

    /**
     * A user's own category under an optional visible parent, which must be top-level.
     */
    public static function own(string $id, int $ownerId, CategoryName $name, ?self $parent, DateTimeImmutable $now): self
    {
        if (null !== $parent && null !== $parent->parentId) {
            throw ValidationFailed::forField('parentId', 'A subcategory cannot have subcategories.');
        }

        return new self($id, $ownerId, $parent?->id, $name->value, $now);
    }

    public function categoryId(): string
    {
        return $this->id;
    }

    public function ownerId(): ?int
    {
        return $this->ownerId;
    }

    public function parentId(): ?string
    {
        return $this->parentId;
    }

    public function name(): string
    {
        return $this->name;
    }

    public function isSystem(): bool
    {
        return null === $this->ownerId;
    }

    public function siblingScope(): string
    {
        return $this->siblingScope;
    }

    public function createdAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }
}
