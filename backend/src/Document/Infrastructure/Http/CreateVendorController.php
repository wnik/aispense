<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\FindOrCreateVendor;
use App\Document\Domain\Vendor\Address;
use App\Document\Domain\Vendor\Vendor;
use App\Document\Domain\Vendor\VendorDraft;
use App\Document\Infrastructure\Http\RateLimit\DocumentRateLimits;
use App\Identity\Contract\CurrentUser;
use App\Shared\Domain\ViolationCollector;
use App\Shared\Infrastructure\Http\JsonBody;
use App\Shared\Infrastructure\Http\JsonObject;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * POST /api/vendors: adds a seller, or answers the existing one with the same tax id (or, without
 * a tax id, the same name), so retries never create duplicates.
 */
#[AsController]
#[OA\Post(
    path: '/api/vendors',
    operationId: 'createVendor',
    description: 'Adds a seller. A tax id (Polish NIP) is checked with its checksum. An existing seller with the same tax id, or the same name when no tax id is given, is returned with 200.',
    summary: 'Add a vendor',
    security: [['sessionCookie' => []]],
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\JsonContent(
            required: ['name'],
            properties: [
                new OA\Property(property: 'name', type: 'string', maxLength: 200),
                new OA\Property(property: 'taxId', type: ['string', 'null']),
                new OA\Property(property: 'address', oneOf: [new OA\Schema(ref: '#/components/schemas/Address'), new OA\Schema(type: 'null')]),
            ],
            type: 'object',
        ),
    ),
    tags: ['Vendors'],
    responses: [
        new OA\Response(response: 201, description: 'The vendor was added.', content: new OA\JsonContent(ref: '#/components/schemas/Vendor')),
        new OA\Response(response: 200, description: 'The existing vendor.', content: new OA\JsonContent(ref: '#/components/schemas/Vendor')),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/PayloadTooLarge', response: 413), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/TooManyRequests', response: 429), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class CreateVendorController
{
    public function __construct(
        private FindOrCreateVendor $findOrCreateVendor,
        private DocumentRateLimits $rateLimits,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(Request $request): JsonResponse
    {
        $ownerId = $this->currentUser->userId();
        $this->rateLimits->catalogCreate($ownerId);
        [$vendor, $created] = $this->findOrCreateVendor->resolve($ownerId, self::draft(JsonBody::decode($request)));

        return new JsonResponse(self::represent($vendor), $created ? Response::HTTP_CREATED : Response::HTTP_OK);
    }

    private static function draft(JsonObject $body): VendorDraft
    {
        $collector = new ViolationCollector();
        $address = $collector->attempt(static fn (): Address => AddressInput::fromJson($body->object('address'), 'address'));
        $draft = $collector->attempt(static fn (): VendorDraft => VendorDraft::fromInput($body->string('name'), $body->optionalString('taxId'), $address ?? new Address()));
        if (null === $draft || null === $address) {
            throw $collector->failure();
        }

        return $draft;
    }

    /**
     * @return array{id: string, name: string, taxId: string|null, address: Address|null}
     */
    private static function represent(Vendor $vendor): array
    {
        $address = $vendor->address();

        return ['id' => $vendor->vendorId(), 'name' => $vendor->name(), 'taxId' => $vendor->taxId(), 'address' => $address->isEmpty() ? null : $address];
    }
}
