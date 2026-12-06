<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\UpdateDocument;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\JsonBody;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * PATCH /api/documents/{id}: changes the kind and the optional data of a document (merge-patch).
 */
#[AsController]
#[OA\Patch(
    path: '/api/documents/{id}',
    operationId: 'updateDocument',
    description: 'Merge-patch: an absent field stays, null clears it, a nested object (billingPeriod, placeOfPurchase, buyer) replaces the whole group. The status never changes here.',
    summary: 'Update a document',
    security: [['sessionCookie' => []]],
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\JsonContent(
            properties: [
                new OA\Property(property: 'kind', type: 'string', enum: ['receipt', 'invoice', 'bill']),
                new OA\Property(property: 'documentNumber', type: ['string', 'null'], maxLength: 64),
                new OA\Property(property: 'issueDate', type: ['string', 'null'], format: 'date'),
                new OA\Property(property: 'saleDate', type: ['string', 'null'], format: 'date'),
                new OA\Property(property: 'dueDate', type: ['string', 'null'], format: 'date'),
                new OA\Property(property: 'billingPeriod', properties: [new OA\Property(property: 'from', type: ['string', 'null'], format: 'date'), new OA\Property(property: 'to', type: ['string', 'null'], format: 'date')], type: ['object', 'null']),
                new OA\Property(property: 'paymentMethod', type: ['string', 'null'], enum: ['cash', 'card', 'transfer', 'other', null]),
                new OA\Property(property: 'placeOfPurchase', oneOf: [new OA\Schema(ref: '#/components/schemas/Address'), new OA\Schema(type: 'null')]),
                new OA\Property(property: 'buyer', properties: [new OA\Property(property: 'name', type: ['string', 'null']), new OA\Property(property: 'taxId', type: ['string', 'null']), new OA\Property(property: 'address', oneOf: [new OA\Schema(ref: '#/components/schemas/Address'), new OA\Schema(type: 'null')])], type: ['object', 'null']),
            ],
            type: 'object',
        ),
    ),
    tags: ['Documents'],
    parameters: [new OA\PathParameter(name: 'id', required: true, schema: new OA\Schema(type: 'string', format: 'uuid'))],
    responses: [
        new OA\Response(response: 200, description: 'The changed document.', content: new OA\JsonContent(ref: '#/components/schemas/Document')),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/PayloadTooLarge', response: 413), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class UpdateDocumentController
{
    public function __construct(
        private UpdateDocument $updateDocument,
        private DocumentPresenter $presenter,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(string $id, Request $request): JsonResponse
    {
        $ownerId = $this->currentUser->userId();
        $revision = DocumentRevisionInput::fromJson(JsonBody::decode($request));
        $this->updateDocument->update($ownerId, $id, $revision);

        return $this->presenter->present($ownerId, $id);
    }
}
