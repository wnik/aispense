<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http\OpenApi;

use OpenApi\Attributes as OA;

/**
 * The named representations of the Document context, referenced by its operations.
 */
#[OA\Schema(
    schema: 'Address',
    required: ['street', 'postalCode', 'city', 'country'],
    properties: [
        new OA\Property(property: 'street', type: ['string', 'null'], maxLength: 200),
        new OA\Property(property: 'postalCode', type: ['string', 'null'], maxLength: 16),
        new OA\Property(property: 'city', type: ['string', 'null'], maxLength: 100),
        new OA\Property(property: 'country', description: 'ISO 3166-1 alpha-2.', type: ['string', 'null']),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'CategoryReference',
    required: ['id', 'name', 'system', 'parent'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'name', type: 'string'),
        new OA\Property(property: 'system', type: 'boolean'),
        new OA\Property(
            property: 'parent',
            description: 'The top-level category of a subcategory; null for a top-level category.',
            required: ['id', 'name'],
            properties: [
                new OA\Property(property: 'id', type: 'string', format: 'uuid'),
                new OA\Property(property: 'name', type: 'string'),
            ],
            type: ['object', 'null'],
            additionalProperties: false,
        ),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'Category',
    required: ['id', 'name', 'parentId', 'system'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'name', type: 'string'),
        new OA\Property(property: 'parentId', type: ['string', 'null'], format: 'uuid'),
        new OA\Property(property: 'system', type: 'boolean'),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'VendorEntry',
    required: ['id', 'name', 'taxId'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'name', type: 'string'),
        new OA\Property(property: 'taxId', type: ['string', 'null']),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'Vendor',
    required: ['id', 'name', 'taxId', 'address'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'name', type: 'string'),
        new OA\Property(property: 'taxId', type: ['string', 'null']),
        new OA\Property(property: 'address', oneOf: [new OA\Schema(ref: '#/components/schemas/Address'), new OA\Schema(type: 'null')]),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'DocumentSummary',
    required: ['id', 'status', 'kind', 'uploadedAt', 'fileName', 'contentType', 'expenseDate', 'amount', 'currency', 'vendor', 'category'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'status', description: 'details_missing or complete; later features add states, unknown ones read as "unknown".', type: 'string'),
        new OA\Property(property: 'kind', type: 'string', enum: ['receipt', 'invoice', 'bill']),
        new OA\Property(property: 'uploadedAt', type: 'string', format: 'date-time'),
        new OA\Property(property: 'fileName', type: 'string'),
        new OA\Property(property: 'contentType', type: 'string', enum: ['image/jpeg', 'image/png', 'application/pdf']),
        new OA\Property(property: 'expenseDate', type: ['string', 'null'], format: 'date'),
        new OA\Property(property: 'amount', description: 'Decimal string with the currency\'s minor digits.', type: ['string', 'null']),
        new OA\Property(property: 'currency', type: ['string', 'null']),
        new OA\Property(
            property: 'vendor',
            required: ['id', 'name'],
            properties: [
                new OA\Property(property: 'id', type: 'string', format: 'uuid'),
                new OA\Property(property: 'name', type: 'string'),
            ],
            type: ['object', 'null'],
            additionalProperties: false,
        ),
        new OA\Property(property: 'category', oneOf: [new OA\Schema(ref: '#/components/schemas/CategoryReference'), new OA\Schema(type: 'null')]),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'LineItem',
    required: ['id', 'position', 'description', 'quantity', 'unit', 'unitPrice', 'discount', 'lineTotal', 'vatRate', 'category'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'position', type: 'integer'),
        new OA\Property(property: 'description', type: 'string'),
        new OA\Property(property: 'quantity', type: 'string'),
        new OA\Property(property: 'unit', type: ['string', 'null'], enum: ['pcs', 'kg', 'g', 'l', 'ml', 'kWh', 'm3', 'h', 'service', 'other', null]),
        new OA\Property(property: 'unitPrice', type: 'string'),
        new OA\Property(property: 'discount', type: 'string'),
        new OA\Property(property: 'lineTotal', type: 'string'),
        new OA\Property(property: 'vatRate', type: ['string', 'null'], enum: ['23', '8', '5', '0', 'zw', 'np', null]),
        new OA\Property(property: 'category', oneOf: [new OA\Schema(ref: '#/components/schemas/CategoryReference'), new OA\Schema(type: 'null')]),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'VatLine',
    required: ['rate', 'net', 'vat', 'gross'],
    properties: [
        new OA\Property(property: 'rate', type: 'string', enum: ['23', '8', '5', '0', 'zw', 'np']),
        new OA\Property(property: 'net', type: 'string'),
        new OA\Property(property: 'vat', type: 'string'),
        new OA\Property(property: 'gross', type: 'string'),
    ],
    type: 'object',
    additionalProperties: false,
)]
#[OA\Schema(
    schema: 'Document',
    required: ['id', 'status', 'kind', 'uploadedAt', 'updatedAt', 'fileName', 'contentType', 'sizeBytes', 'expenseDate', 'amount', 'currency', 'vendor', 'category', 'documentNumber', 'issueDate', 'saleDate', 'dueDate', 'billingPeriod', 'paymentMethod', 'placeOfPurchase', 'buyer', 'items', 'vatLines'],
    properties: [
        new OA\Property(property: 'id', type: 'string', format: 'uuid'),
        new OA\Property(property: 'status', type: 'string'),
        new OA\Property(property: 'kind', type: 'string', enum: ['receipt', 'invoice', 'bill']),
        new OA\Property(property: 'uploadedAt', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updatedAt', type: 'string', format: 'date-time'),
        new OA\Property(property: 'fileName', type: 'string'),
        new OA\Property(property: 'contentType', type: 'string', enum: ['image/jpeg', 'image/png', 'application/pdf']),
        new OA\Property(property: 'sizeBytes', type: 'integer'),
        new OA\Property(property: 'expenseDate', type: ['string', 'null'], format: 'date'),
        new OA\Property(property: 'amount', type: ['string', 'null']),
        new OA\Property(property: 'currency', type: ['string', 'null']),
        new OA\Property(property: 'vendor', oneOf: [new OA\Schema(ref: '#/components/schemas/Vendor'), new OA\Schema(type: 'null')]),
        new OA\Property(property: 'category', oneOf: [new OA\Schema(ref: '#/components/schemas/CategoryReference'), new OA\Schema(type: 'null')]),
        new OA\Property(property: 'documentNumber', type: ['string', 'null']),
        new OA\Property(property: 'issueDate', type: ['string', 'null'], format: 'date'),
        new OA\Property(property: 'saleDate', type: ['string', 'null'], format: 'date'),
        new OA\Property(property: 'dueDate', type: ['string', 'null'], format: 'date'),
        new OA\Property(
            property: 'billingPeriod',
            required: ['from', 'to'],
            properties: [
                new OA\Property(property: 'from', type: ['string', 'null'], format: 'date'),
                new OA\Property(property: 'to', type: ['string', 'null'], format: 'date'),
            ],
            type: ['object', 'null'],
            additionalProperties: false,
        ),
        new OA\Property(property: 'paymentMethod', type: ['string', 'null'], enum: ['cash', 'card', 'transfer', 'other', null]),
        new OA\Property(property: 'placeOfPurchase', oneOf: [new OA\Schema(ref: '#/components/schemas/Address'), new OA\Schema(type: 'null')]),
        new OA\Property(
            property: 'buyer',
            required: ['name', 'taxId', 'address'],
            properties: [
                new OA\Property(property: 'name', type: ['string', 'null']),
                new OA\Property(property: 'taxId', type: ['string', 'null']),
                new OA\Property(property: 'address', oneOf: [new OA\Schema(ref: '#/components/schemas/Address'), new OA\Schema(type: 'null')]),
            ],
            type: ['object', 'null'],
            additionalProperties: false,
        ),
        new OA\Property(property: 'items', type: 'array', items: new OA\Items(ref: '#/components/schemas/LineItem')),
        new OA\Property(property: 'vatLines', type: 'array', items: new OA\Items(ref: '#/components/schemas/VatLine')),
    ],
    type: 'object',
    additionalProperties: false,
)]
final class DocumentSchemas
{
}
