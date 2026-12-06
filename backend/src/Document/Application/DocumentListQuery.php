<?php

declare(strict_types=1);

namespace App\Document\Application;

/**
 * Read port: the owner's documents, newest first, in keyset pages.
 *
 * @phpstan-type CategoryReference array{id: string, name: string, system: bool, parent: array{id: string, name: string}|null}
 * @phpstan-type DocumentSummary array{id: string, status: string, kind: string, uploadedAt: string, fileName: string, contentType: string, expenseDate: string|null, amount: string|null, currency: string|null, vendor: array{id: string, name: string}|null, category: CategoryReference|null}
 */
interface DocumentListQuery
{
    /**
     * At most $limit documents with an id below $beforeId (all when null), newest first.
     *
     * @return list<DocumentSummary>
     */
    public function page(int $ownerId, ?int $status, ?string $beforeId, int $limit): array;

    /**
     * The number of the owner's documents in the status, counted up to $cap.
     */
    public function countByStatus(int $ownerId, int $status, int $cap): int;
}
