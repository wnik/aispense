<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

/**
 * Port: the documents of all owners. Every lookup is scoped to an owner.
 */
interface DocumentRepository
{
    /**
     * Stores a new document; false when the owner already has one with the same idempotency key.
     */
    public function add(Document $document): bool;

    public function findOwned(string $id, int $ownerId): ?Document;

    /**
     * Like findOwned, and locks the document until the surrounding transaction ends.
     */
    public function lockOwned(string $id, int $ownerId): ?Document;

    public function findByIdempotencyKey(int $ownerId, string $idempotencyKey): ?Document;

    public function save(Document $document): void;

    public function remove(Document $document): void;

    /**
     * The ids among the given ones that belong to a stored document of any owner (one query).
     *
     * @param list<string> $ids canonical UUIDs
     *
     * @return list<string>
     */
    public function existingIds(array $ids): array;
}
