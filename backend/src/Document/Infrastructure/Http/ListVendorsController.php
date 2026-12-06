<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\VendorSearch;
use App\Document\Domain\Vendor\Vendor;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\ApiProblem;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/vendors: the user's vendors whose name starts with q, by name, in keyset pages.
 */
#[AsController]
#[OA\Get(
    path: '/api/vendors',
    operationId: 'listVendors',
    description: 'The signed-in user\'s vendors whose name starts with q (case- and accent-insensitive), ordered by name.',
    summary: 'Search vendors',
    security: [['sessionCookie' => []]],
    tags: ['Vendors'],
    parameters: [
        new OA\QueryParameter(name: 'q', required: false, schema: new OA\Schema(type: 'string', maxLength: 200)),
        new OA\QueryParameter(name: 'limit', required: false, schema: new OA\Schema(type: 'integer', default: 10, maximum: 20, minimum: 1)),
        new OA\QueryParameter(name: 'cursor', required: false, schema: new OA\Schema(type: 'string')),
    ],
    responses: [
        new OA\Response(
            response: 200,
            description: 'One page of vendors.',
            content: new OA\JsonContent(
                required: ['items', 'nextCursor'],
                properties: [
                    new OA\Property(property: 'items', type: 'array', items: new OA\Items(ref: '#/components/schemas/VendorEntry')),
                    new OA\Property(property: 'nextCursor', type: ['string', 'null']),
                ],
                type: 'object',
                additionalProperties: false,
            ),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ListVendorsController
{
    private const int DEFAULT_LIMIT = 10;
    private const int MAX_LIMIT = 20;
    private const int MAX_QUERY_LENGTH = 200;

    public function __construct(
        private VendorSearch $vendors,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(Request $request): JsonResponse
    {
        $query = QueryParameters::string($request, 'q');
        if (null !== $query && mb_strlen($query) > self::MAX_QUERY_LENGTH) {
            throw ApiProblem::invalid('q', \sprintf('Use at most %d characters.', self::MAX_QUERY_LENGTH));
        }
        $prefix = null === $query || '' === trim($query) ? null : Vendor::nameKeyOf($query);
        $limit = QueryParameters::limit($request, self::DEFAULT_LIMIT, self::MAX_LIMIT);
        $after = ListCursor::vendorAfter(QueryParameters::string($request, 'cursor'));

        $entries = $this->vendors->page($this->currentUser->userId(), $prefix, $after, $limit + 1);
        $nextCursor = null;
        if (\count($entries) > $limit) {
            $entries = \array_slice($entries, 0, $limit);
            $last = end($entries);
            $nextCursor = false === $last ? null : ListCursor::forVendor($last['nameKey'], $last['id']);
        }
        $items = array_map(static fn (array $entry): array => ['id' => $entry['id'], 'name' => $entry['name'], 'taxId' => $entry['taxId']], $entries);

        return new JsonResponse(['items' => $items, 'nextCursor' => $nextCursor]);
    }
}
