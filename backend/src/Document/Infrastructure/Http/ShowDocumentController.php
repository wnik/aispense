<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Identity\Contract\CurrentUser;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/documents/{id}: one of the signed-in user's documents with its items and VAT lines.
 * Another user's document is a 404, the same as an unknown id.
 */
#[AsController]
#[OA\Get(
    path: '/api/documents/{id}',
    operationId: 'showDocument',
    description: 'One document of the signed-in user, with its line items and VAT breakdown.',
    summary: 'Show a document',
    security: [['sessionCookie' => []]],
    tags: ['Documents'],
    parameters: [new OA\PathParameter(name: 'id', required: true, schema: new OA\Schema(type: 'string', format: 'uuid'))],
    responses: [
        new OA\Response(response: 200, description: 'The document.', content: new OA\JsonContent(ref: '#/components/schemas/Document')),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ShowDocumentController
{
    public function __construct(
        private DocumentPresenter $presenter,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(string $id): JsonResponse
    {
        return $this->presenter->present($this->currentUser->userId(), $id);
    }
}
