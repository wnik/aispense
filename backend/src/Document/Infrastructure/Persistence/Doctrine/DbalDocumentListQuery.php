<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Application\DocumentListQuery;
use App\Shared\Infrastructure\Persistence\Doctrine\ResultRow;
use App\Shared\Infrastructure\Persistence\Doctrine\UuidBinaryType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;

/**
 * One query per page: keyset on the time-ordered id, served by idx_documents_owner_id or
 * idx_documents_owner_status_id; vendor and categories are joined by primary key.
 */
final readonly class DbalDocumentListQuery implements DocumentListQuery
{
    public function __construct(private Connection $connection)
    {
    }

    public function page(int $ownerId, ?int $status, ?string $beforeId, int $limit): array
    {
        // The hint keeps the keyset plan (index range in id order, no filesort) independent of
        // table statistics, which can otherwise prefer another index that starts with owner_id.
        $index = null === $status ? 'idx_documents_owner_id' : 'idx_documents_owner_status_id';
        $sql = DocumentRows::SUMMARY_SELECT.' FROM documents d FORCE INDEX ('.$index.')'.DocumentRows::SUMMARY_JOINS.' WHERE d.owner_id = :owner';
        $parameters = ['owner' => $ownerId];
        $types = ['owner' => ParameterType::INTEGER];
        if (null !== $status) {
            $sql .= ' AND d.status = :status';
            $parameters['status'] = $status;
            $types['status'] = ParameterType::INTEGER;
        }
        if (null !== $beforeId) {
            $sql .= ' AND d.id < :before';
            $parameters['before'] = $beforeId;
            $types['before'] = UuidBinaryType::NAME;
        }
        $sql .= ' ORDER BY d.id DESC LIMIT '.max(1, $limit);

        return array_map(
            static fn (array $values): array => DocumentRows::summary(new ResultRow($values)),
            $this->connection->fetchAllAssociative($sql, $parameters, $types),
        );
    }

    public function countByStatus(int $ownerId, int $status, int $cap): int
    {
        $count = $this->connection->fetchOne(
            'SELECT COUNT(*) FROM (SELECT 1 FROM documents FORCE INDEX (idx_documents_owner_status_id) WHERE owner_id = ? AND status = ? LIMIT '.max(0, $cap).') capped',
            [$ownerId, $status],
            [ParameterType::INTEGER, ParameterType::INTEGER],
        );

        return is_numeric($count) ? (int) $count : 0;
    }
}
