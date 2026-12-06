<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\ReplaceDocumentLines;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\JsonBody;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * PUT /api/documents/{id}/lines: replaces the line items and the VAT breakdown as a whole.
 */
#[AsController]
#[OA\Put(
    path: '/api/documents/{id}/lines',
    operationId: 'replaceDocumentLines',
    description: 'Replaces all line items (at most 200) and VAT lines (at most 10). Amounts are decimal strings in the document currency, which must be set first (409 document_currency_missing). The document total stays authoritative.',
    summary: 'Replace line items and VAT breakdown',
    security: [['sessionCookie' => []]],
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\JsonContent(
            required: ['items', 'vatLines'],
            properties: [
                new OA\Property(
                    property: 'items',
                    type: 'array',
                    items: new OA\Items(
                        required: ['description', 'quantity', 'unitPrice', 'lineTotal'],
                        properties: [
                            new OA\Property(property: 'description', type: 'string', maxLength: 200, minLength: 1),
                            new OA\Property(property: 'quantity', description: 'Up to 3 fraction digits.', type: 'string'),
                            new OA\Property(property: 'unit', type: ['string', 'null'], enum: ['pcs', 'kg', 'g', 'l', 'ml', 'kWh', 'm3', 'h', 'service', 'other', null]),
                            new OA\Property(property: 'unitPrice', type: 'string'),
                            new OA\Property(property: 'discount', type: ['string', 'null']),
                            new OA\Property(property: 'lineTotal', description: 'As printed on the document.', type: 'string'),
                            new OA\Property(property: 'vatRate', type: ['string', 'null'], enum: ['23', '8', '5', '0', 'zw', 'np', null]),
                            new OA\Property(property: 'categoryId', type: ['string', 'null'], format: 'uuid'),
                        ],
                        type: 'object',
                    ),
                    maxItems: 200,
                ),
                new OA\Property(property: 'vatLines', type: 'array', items: new OA\Items(ref: '#/components/schemas/VatLine'), maxItems: 10),
            ],
            type: 'object',
        ),
    ),
    tags: ['Documents'],
    parameters: [new OA\PathParameter(name: 'id', required: true, schema: new OA\Schema(type: 'string', format: 'uuid'))],
    responses: [
        new OA\Response(response: 200, description: 'The document with its new lines.', content: new OA\JsonContent(ref: '#/components/schemas/Document')),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/Conflict', response: 409), new OA\Response(ref: '#/components/responses/PayloadTooLarge', response: 413), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ReplaceDocumentLinesController
{
    public function __construct(
        private ReplaceDocumentLines $replaceLines,
        private DocumentPresenter $presenter,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(string $id, Request $request): JsonResponse
    {
        $ownerId = $this->currentUser->userId();
        $lines = DocumentLinesInput::fromJson(JsonBody::decode($request));
        $this->replaceLines->replace($ownerId, $id, $lines->items, $lines->vatLines);

        return $this->presenter->present($ownerId, $id);
    }
}
