<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Application\VendorSearch;
use App\Shared\Infrastructure\Persistence\Doctrine\ResultRow;
use App\Shared\Infrastructure\Persistence\Doctrine\UuidBinaryType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;

/**
 * One query per page, a range scan of idx_vendors_owner_name_key (owner_id, name_key, id).
 */
final readonly class DbalVendorSearch implements VendorSearch
{
    public function __construct(private Connection $connection)
    {
    }

    public function page(int $ownerId, ?string $nameKeyPrefix, ?array $after, int $limit): array
    {
        $sql = 'SELECT id, name, tax_id, name_key FROM vendors WHERE owner_id = :owner';
        $parameters = ['owner' => $ownerId];
        $types = ['owner' => ParameterType::INTEGER];
        if (null !== $nameKeyPrefix && '' !== $nameKeyPrefix) {
            $sql .= ' AND name_key LIKE :prefix';
            $parameters['prefix'] = addcslashes($nameKeyPrefix, '%_\\').'%';
            $types['prefix'] = ParameterType::STRING;
        }
        if (null !== $after) {
            $sql .= ' AND (name_key, id) > (:afterKey, :afterId)';
            $parameters['afterKey'] = $after['nameKey'];
            $parameters['afterId'] = $after['id'];
            $types['afterKey'] = ParameterType::STRING;
            $types['afterId'] = UuidBinaryType::NAME;
        }
        $sql .= ' ORDER BY name_key, id LIMIT '.max(1, $limit);

        return array_map(static function (array $values): array {
            $row = new ResultRow($values);

            return [
                'id' => $row->uuid('id'),
                'name' => $row->string('name'),
                'taxId' => $row->nullableString('tax_id'),
                'nameKey' => $row->string('name_key'),
            ];
        }, $this->connection->fetchAllAssociative($sql, $parameters, $types));
    }
}
