<?php

declare(strict_types=1);

namespace App\Document\Application;

/**
 * Read port: one owned document with everything the detail view shows, in a constant number of
 * queries.
 *
 * @phpstan-import-type CategoryReference from DocumentListQuery
 *
 * @phpstan-type AddressView array{street: string|null, postalCode: string|null, city: string|null, country: string|null}
 * @phpstan-type ItemView array{id: string, position: int, description: string, quantity: string, unit: string|null, unitPrice: string, discount: string, lineTotal: string, vatRate: string|null, category: CategoryReference|null}
 * @phpstan-type VatLineView array{rate: string, net: string, vat: string, gross: string}
 * @phpstan-type DocumentView array{id: string, status: string, kind: string, uploadedAt: string, updatedAt: string, fileName: string, contentType: string, sizeBytes: int, expenseDate: string|null, amount: string|null, currency: string|null, vendor: array{id: string, name: string, taxId: string|null, address: AddressView|null}|null, category: CategoryReference|null, documentNumber: string|null, issueDate: string|null, saleDate: string|null, dueDate: string|null, billingPeriod: array{from: string|null, to: string|null}|null, paymentMethod: string|null, placeOfPurchase: AddressView|null, buyer: array{name: string|null, taxId: string|null, address: AddressView|null}|null, items: list<ItemView>, vatLines: list<VatLineView>}
 */
interface DocumentDetailQuery
{
    /**
     * @return DocumentView|null null when the document does not exist or belongs to someone else
     */
    public function find(int $ownerId, string $documentId): ?array;
}
