<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\DocumentListQuery;
use App\Document\Domain\Document\DocumentStatus;
use App\Identity\Contract\CurrentUser;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/documents/summary: how many documents still need details, counted up to a cap so the
 * count stays cheap however many documents there are.
 */
#[AsController]
#[OA\Get(
    path: '/api/documents/summary',
    operationId: 'showDocumentSummary',
    description: 'The number of the signed-in user\'s documents with status details_missing, counted up to 10000.',
    summary: 'Documents that need details',
    security: [['sessionCookie' => []]],
    tags: ['Documents'],
    responses: [
        new OA\Response(
            response: 200,
            description: 'The draft count.',
            content: new OA\JsonContent(
                required: ['draftCount', 'draftCountCapped'],
                properties: [
                    new OA\Property(property: 'draftCount', type: 'integer'),
                    new OA\Property(property: 'draftCountCapped', description: 'True when there are at least as many drafts as the cap.', type: 'boolean'),
                ],
                type: 'object',
                additionalProperties: false,
            ),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ShowDocumentSummaryController
{
    public const int DRAFT_COUNT_CAP = 10_000;

    public function __construct(
        private DocumentListQuery $documents,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(): JsonResponse
    {
        $count = $this->documents->countByStatus($this->currentUser->userId(), DocumentStatus::DetailsMissing->value, self::DRAFT_COUNT_CAP);

        return new JsonResponse(['draftCount' => $count, 'draftCountCapped' => $count >= self::DRAFT_COUNT_CAP]);
    }
}
