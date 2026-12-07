<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Application\CategoryList;
use App\Shared\Infrastructure\Persistence\Doctrine\ResultRow;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;

/**
 * One query (ref_or_null on uniq_categories_owner_scope_name), at most 56 system plus 200 own
 * rows. The index is forced: while the table is small MySQL prefers a scan, which grows with the
 * own categories of every user. The seeded ids are time-ordered in seed order, so ordering system
 * rows by id keeps the seed order with parents before children.
 */
final readonly class DbalCategoryList implements CategoryList
{
    private const string SQL = 'SELECT id, name, parent_id, owner_id IS NULL AS is_system FROM categories FORCE INDEX (uniq_categories_owner_scope_name)'
        .' WHERE owner_id = ? OR owner_id IS NULL'
        .' ORDER BY owner_id IS NULL DESC, IF(owner_id IS NULL, id, NULL), parent_id IS NOT NULL, name, id';

    public function __construct(private Connection $connection)
    {
    }

    public function visible(int $ownerId): array
    {
        return array_map(static function (array $values): array {
            $row = new ResultRow($values);

            return [
                'id' => $row->uuid('id'),
                'name' => $row->string('name'),
                'parentId' => $row->nullableUuid('parent_id'),
                'system' => $row->bool('is_system'),
            ];
        }, $this->connection->fetchAllAssociative(self::SQL, [$ownerId], [ParameterType::INTEGER]));
    }
}
