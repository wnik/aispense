<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Domain\Money\Currency;
use App\Shared\Infrastructure\Http\ApiCacheControlSubscriber;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/currencies: the ISO 4217 codes the API accepts with their minor-unit digits. The list is
 * the same for everyone and rarely changes, so the browser may keep it for a day.
 */
#[AsController]
#[OA\Get(
    path: '/api/currencies',
    operationId: 'listCurrencies',
    description: 'The accepted ISO 4217 currency codes and the number of fraction digits of each.',
    summary: 'List currencies',
    security: [['sessionCookie' => []]],
    tags: ['Currencies'],
    responses: [
        new OA\Response(
            response: 200,
            description: 'The currencies.',
            headers: [new OA\Header(header: 'Cache-Control', required: true, schema: new OA\Schema(type: 'string'))],
            content: new OA\JsonContent(
                required: ['items'],
                properties: [
                    new OA\Property(
                        property: 'items',
                        type: 'array',
                        items: new OA\Items(
                            required: ['code', 'minorDigits'],
                            properties: [new OA\Property(property: 'code', type: 'string'), new OA\Property(property: 'minorDigits', type: 'integer')],
                            type: 'object',
                            additionalProperties: false,
                        ),
                    ),
                ],
                type: 'object',
                additionalProperties: false,
            ),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final class ListCurrenciesController
{
    public function __invoke(): JsonResponse
    {
        $items = [];
        foreach (Currency::MINOR_DIGITS as $code => $minorDigits) {
            $items[] = ['code' => $code, 'minorDigits' => $minorDigits];
        }

        return new JsonResponse(['items' => $items], JsonResponse::HTTP_OK, [ApiCacheControlSubscriber::HEADER => 'private, max-age=86400']);
    }
}
