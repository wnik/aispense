<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\CreateCategory;
use App\Document\Infrastructure\Http\RateLimit\DocumentRateLimits;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\JsonBody;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * POST /api/categories: adds an own category, top-level or under a top-level category. Sending a
 * name the user already has in that place answers the existing category (safe to retry).
 */
#[AsController]
#[OA\Post(
    path: '/api/categories',
    operationId: 'createCategory',
    description: 'Adds an own category (1-50 characters). parentId absent or null makes it top-level; the parent must be a top-level category the user sees. The same own name in the same place returns the existing one with 200.',
    summary: 'Add a category',
    security: [['sessionCookie' => []]],
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\JsonContent(
            required: ['name'],
            properties: [
                new OA\Property(property: 'name', type: 'string'),
                new OA\Property(property: 'parentId', type: ['string', 'null'], format: 'uuid'),
            ],
            type: 'object',
        ),
    ),
    tags: ['Categories'],
    responses: [
        new OA\Response(
            response: 201,
            description: 'The category was added.',
            headers: [new OA\Header(header: 'Location', required: true, schema: new OA\Schema(type: 'string'))],
            content: new OA\JsonContent(ref: '#/components/schemas/Category'),
        ),
        new OA\Response(response: 200, description: 'The user already has this category.', content: new OA\JsonContent(ref: '#/components/schemas/Category')),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/PayloadTooLarge', response: 413), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/TooManyRequests', response: 429), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class CreateCategoryController
{
    public function __construct(
        private CreateCategory $createCategory,
        private DocumentRateLimits $rateLimits,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(Request $request): JsonResponse
    {
        $ownerId = $this->currentUser->userId();
        $this->rateLimits->catalogCreate($ownerId);
        $body = JsonBody::decode($request);
        [$category, $created] = $this->createCategory->create($ownerId, $body->string('name'), $body->optionalString('parentId'));
        $representation = ['id' => $category->categoryId(), 'name' => $category->name(), 'parentId' => $category->parentId(), 'system' => $category->isSystem()];
        if (!$created) {
            return new JsonResponse($representation);
        }

        return new JsonResponse($representation, Response::HTTP_CREATED, ['Location' => '/api/categories/'.$category->categoryId()]);
    }
}
