<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\UploadDocument;
use App\Document\Infrastructure\Http\RateLimit\DocumentRateLimits;
use App\Identity\Contract\CurrentUser;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * POST /api/documents: stores one uploaded file as a draft document. Safe to retry: the same
 * Idempotency-Key with the same file answers the stored document again.
 */
#[AsController]
#[OA\Post(
    path: '/api/documents',
    operationId: 'uploadDocument',
    description: 'Uploads one JPEG, PNG or PDF file (at most 10 MB, type checked by content) as a document with status details_missing. Retrying with the same Idempotency-Key and the same file returns the stored document with 200.',
    summary: 'Upload a document',
    security: [['sessionCookie' => []]],
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\MediaType(
            mediaType: 'multipart/form-data',
            schema: new OA\Schema(
                required: ['file'],
                properties: [
                    new OA\Property(property: 'file', type: 'string', format: 'binary'),
                    new OA\Property(property: 'kind', type: 'string', default: 'receipt', enum: ['receipt', 'invoice', 'bill']),
                ],
                type: 'object',
            ),
        ),
    ),
    tags: ['Documents'],
    parameters: [
        new OA\HeaderParameter(name: 'Idempotency-Key', description: 'A UUID per file and upload attempt series.', required: true, schema: new OA\Schema(type: 'string', format: 'uuid')),
    ],
    responses: [
        new OA\Response(
            response: 201,
            description: 'The document was stored.',
            headers: [new OA\Header(header: 'Location', description: 'The URL of the document.', required: true, schema: new OA\Schema(type: 'string'))],
            content: new OA\JsonContent(ref: '#/components/schemas/Document'),
        ),
        new OA\Response(
            response: 200,
            description: 'A retry: the document stored earlier with this key.',
            headers: [new OA\Header(header: 'Idempotent-Replayed', description: 'Always "true".', required: true, schema: new OA\Schema(type: 'string'))],
            content: new OA\JsonContent(ref: '#/components/schemas/Document'),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/Forbidden', response: 403), new OA\Response(ref: '#/components/responses/Conflict', response: 409), new OA\Response(ref: '#/components/responses/PayloadTooLarge', response: 413), new OA\Response(ref: '#/components/responses/UnsupportedMediaType', response: 415), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/TooManyRequests', response: 429), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class UploadDocumentController
{
    public function __construct(
        private UploadDocument $uploadDocument,
        private DocumentPresenter $presenter,
        private DocumentRateLimits $rateLimits,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(Request $request): JsonResponse
    {
        $ownerId = $this->currentUser->userId();
        $this->rateLimits->upload($ownerId, $request);
        $key = UploadInput::idempotencyKey($request);
        $outcome = $this->uploadDocument->upload($ownerId, UploadInput::kind($request), $key, UploadInput::file($request));
        $documentId = $outcome->document->documentId();
        if ($outcome->replayed) {
            return $this->presenter->present($ownerId, $documentId, Response::HTTP_OK, ['Idempotent-Replayed' => 'true']);
        }

        return $this->presenter->present($ownerId, $documentId, Response::HTTP_CREATED, ['Location' => '/api/documents/'.$documentId]);
    }
}
