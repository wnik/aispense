<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\CompleteDocumentDetails;
use App\Document\Application\DetailsInput;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\JsonBody;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * PUT /api/documents/{id}/details: sets the expense details; the document becomes complete.
 */
#[AsController]
#[OA\Put(
    path: '/api/documents/{id}/details',
    operationId: 'completeDocumentDetails',
    description: 'Sets amount, currency, expense date, vendor and category. The amount is a decimal string greater than 0 with at most the currency\'s minor digits; the date is not in the future (Europe/Warsaw). The document becomes complete.',
    summary: 'Complete the expense details',
    security: [['sessionCookie' => []]],
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\JsonContent(
            required: ['amount', 'expenseDate', 'vendorId', 'categoryId'],
            properties: [
                new OA\Property(property: 'amount', type: 'string', example: '123.45'),
                new OA\Property(property: 'currency', type: 'string', default: 'PLN'),
                new OA\Property(property: 'expenseDate', type: 'string', format: 'date'),
                new OA\Property(property: 'vendorId', type: 'string', format: 'uuid'),
                new OA\Property(property: 'categoryId', type: 'string', format: 'uuid'),
            ],
            type: 'object',
        ),
    ),
    tags: ['Documents'],
    parameters: [new OA\PathParameter(name: 'id', required: true, schema: new OA\Schema(type: 'string', format: 'uuid'))],
    responses: [
        new OA\Response(response: 200, description: 'The complete document.', content: new OA\JsonContent(ref: '#/components/schemas/Document')),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/PayloadTooLarge', response: 413), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class CompleteDocumentDetailsController
{
    public function __construct(
        private CompleteDocumentDetails $completeDetails,
        private DocumentPresenter $presenter,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(string $id, Request $request): JsonResponse
    {
        $ownerId = $this->currentUser->userId();
        $body = JsonBody::decode($request);
        $input = new DetailsInput(
            $body->optionalString('amount'),
            $body->optionalString('currency'),
            $body->optionalString('expenseDate'),
            $body->optionalString('vendorId'),
            $body->optionalString('categoryId'),
        );
        $this->completeDetails->complete($ownerId, $id, $input);

        return $this->presenter->present($ownerId, $id);
    }
}
