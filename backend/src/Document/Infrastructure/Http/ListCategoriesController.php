<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\CategoryList;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\ApiCacheControlSubscriber;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/categories: the system categories and the user's own, two levels deep.
 */
#[AsController]
#[OA\Get(
    path: '/api/categories',
    operationId: 'listCategories',
    description: 'System categories first in seed order (parents before their subcategories), then the user\'s own by name. At most 256 entries.',
    summary: 'List categories',
    security: [['sessionCookie' => []]],
    tags: ['Categories'],
    responses: [
        new OA\Response(
            response: 200,
            description: 'The visible categories.',
            content: new OA\JsonContent(
                required: ['items'],
                properties: [new OA\Property(property: 'items', type: 'array', items: new OA\Items(ref: '#/components/schemas/Category'))],
                type: 'object',
                additionalProperties: false,
            ),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ListCategoriesController
{
    public function __construct(
        private CategoryList $categories,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(): JsonResponse
    {
        return new JsonResponse(
            ['items' => $this->categories->visible($this->currentUser->userId())],
            JsonResponse::HTTP_OK,
            [ApiCacheControlSubscriber::HEADER => 'private, no-cache'],
        );
    }
}
