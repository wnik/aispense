<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Contract;

use App\Document\Contract\CurrencyTotal;
use App\Document\Contract\ExpenseCategory;
use App\Document\Contract\ExpensePage;
use App\Document\Contract\ExpenseQuery;
use App\Document\Contract\ExpenseVendor;
use App\Document\Contract\ExpenseView;
use App\Document\Domain\Document\DocumentStatus;
use App\Shared\Domain\UuidFormat;
use App\Shared\Infrastructure\Persistence\Doctrine\ResultRow;
use App\Shared\Infrastructure\Persistence\Doctrine\UuidBinaryType;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Symfony\Component\Uid\Uuid;

/**
 * Reads complete documents only. A category scope is resolved by one query on categories (the
 * category and its subcategories, both levels visible to the owner); the sums then filter by
 * `category_id IN (...)`, served by idx_documents_category_owner_status. The page without a
 * category and the item sums walk the owner's complete documents on idx_documents_owner_status_id.
 * Index hints keep these plans, which the architecture names, independent of table statistics.
 */
final readonly class DbalExpenseQuery implements ExpenseQuery
{
    private const string COMPLETE = ' d.owner_id = :owner AND d.status = '.DocumentStatus::Complete->value;

    private const string PAGE_SQL = 'SELECT d.id, d.expense_date, d.amount_minor, d.currency,'
        .' c.id AS category_id, c.name AS category_name, p.id AS parent_id, p.name AS parent_name,'
        .' v.id AS vendor_id, v.name AS vendor_name FROM documents d%s'
        .' JOIN categories c ON c.id = d.category_id LEFT JOIN categories p ON p.id = c.parent_id'
        .' JOIN vendors v ON v.id = d.vendor_id WHERE'.self::COMPLETE;

    private const string BY_CATEGORY = ' FORCE INDEX (idx_documents_category_owner_status)';

    private const string DOCUMENT_TOTALS_SQL = 'SELECT d.currency, SUM(d.amount_minor) AS total FROM documents d'.self::BY_CATEGORY
        .' WHERE'.self::COMPLETE.' AND d.category_id IN (:scope) GROUP BY d.currency ORDER BY d.currency';

    private const string ITEM_TOTALS_SQL = 'SELECT d.currency, SUM(i.line_total_minor) AS total'
        .' FROM documents d FORCE INDEX (idx_documents_owner_status_id) JOIN document_items i ON i.document_id = d.id'
        .' WHERE'.self::COMPLETE.' AND COALESCE(i.category_id, d.category_id) IN (:scope)'
        .' GROUP BY d.currency ORDER BY d.currency';

    private const string REMAINDER_TOTALS_SQL = 'SELECT d.currency, SUM(GREATEST(0, d.amount_minor - COALESCE('
        .'(SELECT SUM(i.line_total_minor) FROM document_items i WHERE i.document_id = d.id), 0))) AS total'
        .' FROM documents d'.self::BY_CATEGORY.' WHERE'.self::COMPLETE.' AND d.category_id IN (:scope) GROUP BY d.currency ORDER BY d.currency';

    public function __construct(private Connection $connection)
    {
    }

    public function page(int $ownerId, ?string $categoryId, ?string $afterDocumentId, int $limit): ExpensePage
    {
        $limit = max(1, min(self::MAX_PAGE_SIZE, $limit));
        $sql = \sprintf(self::PAGE_SQL, null === $categoryId ? ' FORCE INDEX (idx_documents_owner_status_id)' : self::BY_CATEGORY);
        $parameters = ['owner' => $ownerId];
        $types = ['owner' => ParameterType::INTEGER];
        if (null !== $categoryId) {
            $sql .= ' AND d.category_id IN (:scope)';
            $parameters['scope'] = $this->scope($ownerId, $categoryId);
            $types['scope'] = ArrayParameterType::BINARY;
        }
        if (null !== $afterDocumentId && UuidFormat::isValid($afterDocumentId)) {
            $sql .= ' AND d.id < :after';
            $parameters['after'] = $afterDocumentId;
            $types['after'] = UuidBinaryType::NAME;
        }
        $rows = $this->connection->fetchAllAssociative($sql.' ORDER BY d.id DESC LIMIT '.($limit + 1), $parameters, $types);
        $items = array_map(self::expense(...), \array_slice($rows, 0, $limit));
        $last = end($items);

        return new ExpensePage($items, \count($rows) > $limit && false !== $last ? $last->documentId : null);
    }

    public function documentTotals(int $ownerId, string $categoryId): array
    {
        return $this->totals(self::DOCUMENT_TOTALS_SQL, $ownerId, $categoryId);
    }

    public function itemTotals(int $ownerId, string $categoryId): array
    {
        return $this->totals(self::ITEM_TOTALS_SQL, $ownerId, $categoryId);
    }

    public function remainderTotals(int $ownerId, string $categoryId): array
    {
        return $this->totals(self::REMAINDER_TOTALS_SQL, $ownerId, $categoryId);
    }

    /**
     * @return list<CurrencyTotal>
     */
    private function totals(string $sql, int $ownerId, string $categoryId): array
    {
        $rows = $this->connection->fetchAllAssociative(
            $sql,
            ['owner' => $ownerId, 'scope' => $this->scope($ownerId, $categoryId)],
            ['owner' => ParameterType::INTEGER, 'scope' => ArrayParameterType::BINARY],
        );

        return array_map(static function (array $values): CurrencyTotal {
            $row = new ResultRow($values);

            return new CurrencyTotal($row->string('currency'), $row->int('total'));
        }, $rows);
    }

    /**
     * The binary ids of the category and its subcategories visible to the owner; an id that
     * matches no row keeps the IN list valid and empty in effect.
     *
     * @return list<string>
     */
    private function scope(int $ownerId, string $categoryId): array
    {
        $nothing = [str_repeat("\0", 16)];
        if (!UuidFormat::isValid($categoryId)) {
            return $nothing;
        }
        $binaryId = Uuid::fromString($categoryId)->toBinary();
        $ids = $this->connection->fetchFirstColumn(
            'SELECT s.id FROM categories s WHERE (s.owner_id = ? OR s.owner_id IS NULL) AND (s.id = ? OR (s.parent_id = ?'
            .' AND EXISTS (SELECT 1 FROM categories t WHERE t.id = ? AND (t.owner_id = ? OR t.owner_id IS NULL))))',
            [$ownerId, $binaryId, $binaryId, $binaryId, $ownerId],
            [ParameterType::INTEGER, ParameterType::BINARY, ParameterType::BINARY, ParameterType::BINARY, ParameterType::INTEGER],
        );
        $scope = array_values(array_filter($ids, \is_string(...)));

        return [] === $scope ? $nothing : $scope;
    }

    /**
     * @param array<string, mixed> $values
     */
    private static function expense(array $values): ExpenseView
    {
        $row = new ResultRow($values);

        return new ExpenseView(
            $row->uuid('id'),
            $row->string('expense_date'),
            new CurrencyTotal($row->string('currency'), $row->int('amount_minor')),
            new ExpenseCategory(
                $row->uuid('category_id'),
                $row->string('category_name'),
                $row->nullableUuid('parent_id'),
                $row->nullableString('parent_name'),
            ),
            new ExpenseVendor($row->uuid('vendor_id'), $row->string('vendor_name')),
        );
    }
}
