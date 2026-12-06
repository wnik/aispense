<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\DocumentListQuery;
use App\Document\Domain\Document\DocumentStatus;
use App\Identity\Contract\CurrentUser;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/documents: the signed-in user's documents, newest first, in keyset pages.
 */
#[AsController]
#[OA\Get(
    path: '/api/documents',
    operationId: 'listDocuments',
    description: 'The signed-in user\'s documents, newest first. Pass nextCursor as cursor for the next page.',
    summary: 'List documents',
    security: [['sessionCookie' => []]],
    tags: ['Documents'],
    parameters: [
        new OA\QueryParameter(name: 'status', description: 'Only documents in this status.', required: false, schema: new OA\Schema(type: 'string', enum: ['details_missing', 'complete'])),
        new OA\QueryParameter(name: 'limit', required: false, schema: new OA\Schema(type: 'integer', default: 25, maximum: 100, minimum: 1)),
        new OA\QueryParameter(name: 'cursor', required: false, schema: new OA\Schema(type: 'string')),
    ],
    responses: [
        new OA\Response(
            response: 200,
            description: 'One page of documents.',
            content: new OA\JsonContent(
                required: ['items', 'nextCursor'],
                properties: [
                    new OA\Property(property: 'items', type: 'array', items: new OA\Items(ref: '#/components/schemas/DocumentSummary')),
                    new OA\Property(property: 'nextCursor', type: ['string', 'null']),
                ],
                type: 'object',
                additionalProperties: false,
            ),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401),
        new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ListDocumentsController
{
    private const int DEFAULT_LIMIT = 25;
    private const int MAX_LIMIT = 100;

    public function __construct(
        private DocumentListQuery $documents,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(Request $request): JsonResponse
    {
        $statusCode = QueryParameters::string($request, 'status');
        $status = null === $statusCode ? null : DocumentStatus::fromCode($statusCode, 'status')->value;
        $limit = QueryParameters::limit($request, self::DEFAULT_LIMIT, self::MAX_LIMIT);
        $beforeId = ListCursor::documentBefore(QueryParameters::string($request, 'cursor'), $status);

        $items = $this->documents->page($this->currentUser->userId(), $status, $beforeId, $limit + 1);
        $nextCursor = null;
        if (\count($items) > $limit) {
            $items = \array_slice($items, 0, $limit);
            $last = end($items);
            $nextCursor = false === $last ? null : ListCursor::forDocument($last['id'], $status);
        }

        return new JsonResponse(['items' => $items, 'nextCursor' => $nextCursor]);
    }
}
