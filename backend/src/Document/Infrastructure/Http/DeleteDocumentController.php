<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\DeleteDocument;
use App\Identity\Contract\CurrentUser;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * DELETE /api/documents/{id}: deletes a document with its lines and its file.
 */
#[AsController]
#[OA\Delete(
    path: '/api/documents/{id}',
    operationId: 'deleteDocument',
    description: 'Deletes the document, its line items, VAT lines and stored file.',
    summary: 'Delete a document',
    security: [['sessionCookie' => []]],
    tags: ['Documents'],
    parameters: [new OA\PathParameter(name: 'id', required: true, schema: new OA\Schema(type: 'string', format: 'uuid'))],
    responses: [
        new OA\Response(response: 204, description: 'The document was deleted.'),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class DeleteDocumentController
{
    public function __construct(
        private DeleteDocument $deleteDocument,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(string $id): Response
    {
        $this->deleteDocument->delete($this->currentUser->userId(), $id);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }
}
