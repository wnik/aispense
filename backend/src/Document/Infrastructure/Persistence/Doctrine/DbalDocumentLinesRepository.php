<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Domain\Lines\DocumentItem;
use App\Document\Domain\Lines\DocumentLines;
use App\Document\Domain\Lines\DocumentLinesRepository;
use App\Document\Domain\Lines\VatLine;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Symfony\Component\Uid\Uuid;

/**
 * Replaces the lines of a document with a constant number of statements: one DELETE and at most
 * one multi-row INSERT per table, whatever the number of lines.
 */
final readonly class DbalDocumentLinesRepository implements DocumentLinesRepository
{
    private const array ITEM_COLUMNS = ['id', 'document_id', 'position', 'description', 'quantity_milli', 'unit', 'unit_price_minor', 'discount_minor', 'line_total_minor', 'vat_rate', 'category_id'];
    private const array VAT_LINE_COLUMNS = ['id', 'document_id', 'position', 'vat_rate', 'net_minor', 'vat_minor', 'gross_minor'];

    public function __construct(private Connection $connection)
    {
    }

    public function replace(string $documentId, DocumentLines $lines): void
    {
        $document = self::binary($documentId);
        foreach ([DocumentSchema::ITEMS_TABLE, DocumentSchema::VAT_LINES_TABLE] as $table) {
            $this->connection->executeStatement('DELETE FROM '.$table.' WHERE document_id = ?', [$document], [ParameterType::BINARY]);
        }
        $this->insert(DocumentSchema::ITEMS_TABLE, self::ITEM_COLUMNS, array_map(
            static fn (DocumentItem $item): array => [
                self::binary($item->id), $document, $item->position, $item->description, $item->quantityMilli,
                $item->unit?->value, $item->amounts->unitPriceMinor, $item->amounts->discountMinor,
                $item->amounts->lineTotalMinor, $item->vatRate?->value,
                null === $item->categoryId ? null : self::binary($item->categoryId),
            ],
            $lines->items,
        ));
        $this->insert(DocumentSchema::VAT_LINES_TABLE, self::VAT_LINE_COLUMNS, array_map(
            static fn (VatLine $line): array => [
                self::binary($line->id), $document, $line->position, $line->rate->value,
                $line->netMinor, $line->vatMinor, $line->grossMinor,
            ],
            $lines->vatLines,
        ));
    }

    /**
     * @param list<string>                $columns
     * @param list<list<int|string|null>> $rows
     */
    private function insert(string $table, array $columns, array $rows): void
    {
        if ([] === $rows) {
            return;
        }
        $placeholders = '('.implode(', ', array_fill(0, \count($columns), '?')).')';
        $this->connection->executeStatement(
            'INSERT INTO '.$table.' ('.implode(', ', $columns).') VALUES '.implode(', ', array_fill(0, \count($rows), $placeholders)),
            array_merge(...$rows),
        );
    }

    private static function binary(string $uuid): string
    {
        return Uuid::fromString($uuid)->toBinary();
    }
}
