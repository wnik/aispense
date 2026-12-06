<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Document\Application\DocumentDetailQuery;
use App\Document\Application\DocumentListQuery;
use App\Document\Domain\Document\DocumentKind;
use App\Document\Domain\Document\DocumentStatus;
use App\Document\Domain\File\MediaType;
use App\Document\Domain\Money\Currency;
use App\Document\Domain\Money\Money;
use App\Shared\Infrastructure\Persistence\Doctrine\ResultRow;

/**
 * The SQL fragments and row mapping shared by the document read queries, so the list and the
 * detail present a document the same way.
 *
 * @phpstan-import-type CategoryReference from DocumentListQuery
 * @phpstan-import-type DocumentSummary from DocumentListQuery
 * @phpstan-import-type AddressView from DocumentDetailQuery
 */
final class DocumentRows
{
    /** Category columns of the alias "c" and its parent "p", joined by CATEGORY_JOIN. */
    public const string CATEGORY_COLUMNS = 'c.id AS category_id, c.name AS category_name, c.owner_id IS NULL AS category_system, p.id AS parent_id, p.name AS parent_name';

    public const string SUMMARY_SELECT = 'SELECT d.id, d.status, d.kind, d.created_at, d.original_name, d.media_type,'
        .' d.expense_date, d.amount_minor, d.currency, v.id AS vendor_id, v.name AS vendor_name, '.self::CATEGORY_COLUMNS;

    /** The joins of a summary after "FROM documents d" (with or without an index hint). */
    public const string SUMMARY_JOINS = ' LEFT JOIN vendors v ON v.id = d.vendor_id'
        .' LEFT JOIN categories c ON c.id = d.category_id LEFT JOIN categories p ON p.id = c.parent_id';

    /**
     * @return DocumentSummary
     */
    public static function summary(ResultRow $row): array
    {
        $mediaType = MediaType::from($row->int('media_type'));
        $currency = $row->nullableString('currency');
        $vendorId = $row->nullableUuid('vendor_id');

        return [
            'id' => $row->uuid('id'),
            'status' => DocumentStatus::codeOf($row->int('status')),
            'kind' => DocumentKind::from($row->int('kind'))->code(),
            'uploadedAt' => $row->timestamp('created_at'),
            'fileName' => $row->nullableString('original_name') ?? 'document.'.$mediaType->extension(),
            'contentType' => $mediaType->mimeType(),
            'expenseDate' => $row->nullableString('expense_date'),
            'amount' => self::money($row->nullableInt('amount_minor'), $currency),
            'currency' => $currency,
            'vendor' => null === $vendorId ? null : ['id' => $vendorId, 'name' => $row->string('vendor_name')],
            'category' => self::category($row),
        ];
    }

    /**
     * The category of CATEGORY_COLUMNS, or null when the row has none.
     *
     * @return CategoryReference|null
     */
    public static function category(ResultRow $row): ?array
    {
        $categoryId = $row->nullableUuid('category_id');
        if (null === $categoryId) {
            return null;
        }
        $parentId = $row->nullableUuid('parent_id');

        return [
            'id' => $categoryId,
            'name' => $row->string('category_name'),
            'system' => $row->bool('category_system'),
            'parent' => null === $parentId ? null : ['id' => $parentId, 'name' => $row->string('parent_name')],
        ];
    }

    /**
     * The decimal text of an amount in minor units, with the digits of its currency.
     */
    public static function money(?int $minor, ?string $currency): ?string
    {
        if (null === $minor) {
            return null;
        }

        return Money::format($minor, Currency::fromCode($currency ?? Currency::DEFAULT)->minorDigits);
    }

    /**
     * The address in the columns <prefix>street, <prefix>postal_code, ..., or null when all are empty.
     *
     * @return AddressView|null
     */
    public static function address(ResultRow $row, string $prefix): ?array
    {
        $address = [
            'street' => $row->nullableString($prefix.'street'),
            'postalCode' => $row->nullableString($prefix.'postal_code'),
            'city' => $row->nullableString($prefix.'city'),
            'country' => $row->nullableString($prefix.'country'),
        ];

        return [] === array_filter($address, static fn (?string $part): bool => null !== $part) ? null : $address;
    }
}
