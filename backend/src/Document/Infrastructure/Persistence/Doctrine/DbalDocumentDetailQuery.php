<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Application\DocumentDetailQuery;
use App\Document\Domain\Document\PaymentMethod;
use App\Document\Domain\Lines\Quantity;
use App\Document\Domain\Lines\UnitOfMeasure;
use App\Document\Domain\Lines\VatRate;
use App\Shared\Domain\UuidFormat;
use App\Shared\Infrastructure\Persistence\Doctrine\ResultRow;
use App\Shared\Infrastructure\Persistence\Doctrine\UuidBinaryType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;

/**
 * Three queries whatever the document holds: the document with its vendor and categories, its
 * items with their categories, and its VAT lines.
 *
 * @phpstan-import-type AddressView from DocumentDetailQuery
 * @phpstan-import-type DocumentView from DocumentDetailQuery
 * @phpstan-import-type ItemView from DocumentDetailQuery
 * @phpstan-import-type VatLineView from DocumentDetailQuery
 */
final readonly class DbalDocumentDetailQuery implements DocumentDetailQuery
{
    private const string DOCUMENT_SQL = DocumentRows::SUMMARY_SELECT
        .', d.updated_at, d.size_bytes, v.tax_id AS vendor_tax_id, v.street AS vendor_street,'
        .' v.postal_code AS vendor_postal_code, v.city AS vendor_city, v.country AS vendor_country,'
        .' d.document_number, d.issue_date, d.sale_date, d.due_date, d.period_from, d.period_to, d.payment_method,'
        .' d.pos_street, d.pos_postal_code, d.pos_city, d.pos_country, d.buyer_name, d.buyer_tax_id,'
        .' d.buyer_street, d.buyer_postal_code, d.buyer_city, d.buyer_country'
        .' FROM documents d'.DocumentRows::SUMMARY_JOINS.' WHERE d.id = ? AND d.owner_id = ?';

    private const string ITEMS_SQL = 'SELECT i.id, i.position, i.description, i.quantity_milli, i.unit,'
        .' i.unit_price_minor, i.discount_minor, i.line_total_minor, i.vat_rate, '.DocumentRows::CATEGORY_COLUMNS
        .' FROM document_items i LEFT JOIN categories c ON c.id = i.category_id'
        .' LEFT JOIN categories p ON p.id = c.parent_id WHERE i.document_id = ? ORDER BY i.position';

    private const string VAT_LINES_SQL = 'SELECT vat_rate, net_minor, vat_minor, gross_minor'
        .' FROM document_vat_lines WHERE document_id = ? ORDER BY position';

    public function __construct(private Connection $connection)
    {
    }

    public function find(int $ownerId, string $documentId): ?array
    {
        if (!UuidFormat::isValid($documentId)) {
            return null;
        }
        $values = $this->connection->fetchAssociative(
            self::DOCUMENT_SQL,
            [$documentId, $ownerId],
            [UuidBinaryType::NAME, ParameterType::INTEGER],
        );
        if (false === $values) {
            return null;
        }
        $row = new ResultRow($values);
        $currency = $row->nullableString('currency');

        return $this->document($row, $this->items($documentId, $currency), $this->vatLines($documentId, $currency));
    }

    /**
     * @param list<ItemView>    $items
     * @param list<VatLineView> $vatLines
     *
     * @return DocumentView
     */
    private function document(ResultRow $row, array $items, array $vatLines): array
    {
        $summary = DocumentRows::summary($row);
        $vendor = null === $summary['vendor'] ? null : $summary['vendor'] + [
            'taxId' => $row->nullableString('vendor_tax_id'),
            'address' => DocumentRows::address($row, 'vendor_'),
        ];

        return array_merge($summary, [
            'updatedAt' => $row->timestamp('updated_at'),
            'sizeBytes' => $row->int('size_bytes'),
            'vendor' => $vendor,
            'documentNumber' => $row->nullableString('document_number'),
            'issueDate' => $row->nullableString('issue_date'),
            'saleDate' => $row->nullableString('sale_date'),
            'dueDate' => $row->nullableString('due_date'),
            'billingPeriod' => $this->billingPeriod($row),
            'paymentMethod' => PaymentMethod::tryFrom($row->nullableInt('payment_method') ?? 0)?->code(),
            'placeOfPurchase' => DocumentRows::address($row, 'pos_'),
            'buyer' => $this->buyer($row),
            'items' => $items,
            'vatLines' => $vatLines,
        ]);
    }

    /**
     * @return array{from: string|null, to: string|null}|null
     */
    private function billingPeriod(ResultRow $row): ?array
    {
        $from = $row->nullableString('period_from');
        $until = $row->nullableString('period_to');

        return null === $from && null === $until ? null : ['from' => $from, 'to' => $until];
    }

    /**
     * @return array{name: string|null, taxId: string|null, address: AddressView|null}|null
     */
    private function buyer(ResultRow $row): ?array
    {
        $buyer = [
            'name' => $row->nullableString('buyer_name'),
            'taxId' => $row->nullableString('buyer_tax_id'),
            'address' => DocumentRows::address($row, 'buyer_'),
        ];

        return null === $buyer['name'] && null === $buyer['taxId'] && null === $buyer['address'] ? null : $buyer;
    }

    /**
     * @return list<ItemView>
     */
    private function items(string $documentId, ?string $currency): array
    {
        $rows = $this->connection->fetchAllAssociative(self::ITEMS_SQL, [$documentId], [UuidBinaryType::NAME]);

        return array_map(static function (array $values) use ($currency): array {
            $row = new ResultRow($values);
            $unit = $row->nullableInt('unit');
            $vatRate = $row->nullableInt('vat_rate');

            return [
                'id' => $row->uuid('id'),
                'position' => $row->int('position'),
                'description' => $row->string('description'),
                'quantity' => Quantity::format($row->int('quantity_milli')),
                'unit' => null === $unit ? null : UnitOfMeasure::from($unit)->code(),
                'unitPrice' => (string) DocumentRows::money($row->int('unit_price_minor'), $currency),
                'discount' => (string) DocumentRows::money($row->int('discount_minor'), $currency),
                'lineTotal' => (string) DocumentRows::money($row->int('line_total_minor'), $currency),
                'vatRate' => null === $vatRate ? null : VatRate::from($vatRate)->code(),
                'category' => DocumentRows::category($row),
            ];
        }, $rows);
    }

    /**
     * @return list<VatLineView>
     */
    private function vatLines(string $documentId, ?string $currency): array
    {
        $rows = $this->connection->fetchAllAssociative(self::VAT_LINES_SQL, [$documentId], [UuidBinaryType::NAME]);

        return array_map(static function (array $values) use ($currency): array {
            $row = new ResultRow($values);

            return [
                'rate' => VatRate::from($row->int('vat_rate'))->code(),
                'net' => (string) DocumentRows::money($row->int('net_minor'), $currency),
                'vat' => (string) DocumentRows::money($row->int('vat_minor'), $currency),
                'gross' => (string) DocumentRows::money($row->int('gross_minor'), $currency),
            ];
        }, $rows);
    }
}
