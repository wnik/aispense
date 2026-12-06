<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Domain\Document\DocumentNotFound;
use App\Document\Domain\Document\DocumentRepository;
use App\Document\Infrastructure\Http\RateLimit\DocumentRateLimits;
use App\Identity\Contract\CurrentUser;
use App\Shared\Infrastructure\Http\ApiProblem;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/documents/{id}/file: the stored file of an owned document, to view or download. The
 * backend checks access; the bytes come from nginx (X-Accel-Redirect) or, in dev, a stream.
 */
#[AsController]
#[OA\Get(
    path: '/api/documents/{id}/file',
    operationId: 'showDocumentFile',
    description: 'The stored file with Content-Type from its checked media type, Content-Disposition, X-Content-Type-Options: nosniff, a Content-Security-Policy and Cache-Control: private, no-store.',
    summary: 'View or download the file',
    security: [['sessionCookie' => []]],
    tags: ['Documents'],
    parameters: [
        new OA\PathParameter(name: 'id', required: true, schema: new OA\Schema(type: 'string', format: 'uuid')),
        new OA\QueryParameter(name: 'disposition', required: false, schema: new OA\Schema(type: 'string', default: 'inline', enum: ['inline', 'attachment'])),
    ],
    responses: [
        new OA\Response(
            response: 200,
            description: 'The file (the body is the file; behind nginx it is sent by nginx).',
            headers: [
                new OA\Header(header: 'Content-Disposition', required: true, schema: new OA\Schema(type: 'string')),
                new OA\Header(header: 'X-Content-Type-Options', required: true, schema: new OA\Schema(type: 'string')),
                new OA\Header(header: 'Content-Security-Policy', required: true, schema: new OA\Schema(type: 'string')),
            ],
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401), new OA\Response(ref: '#/components/responses/NotFound', response: 404), new OA\Response(ref: '#/components/responses/UnprocessableEntity', response: 422), new OA\Response(ref: '#/components/responses/TooManyRequests', response: 429), new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class ShowDocumentFileController
{
    public function __construct(
        private DocumentRepository $documents,
        private FileResponseFactory $files,
        private DocumentRateLimits $rateLimits,
        private CurrentUser $currentUser,
    ) {
    }

    public function __invoke(string $id, Request $request): Response
    {
        $ownerId = $this->currentUser->userId();
        $disposition = QueryParameters::string($request, 'disposition') ?? HeaderUtils::DISPOSITION_INLINE;
        if (!\in_array($disposition, [HeaderUtils::DISPOSITION_INLINE, HeaderUtils::DISPOSITION_ATTACHMENT], true)) {
            throw ApiProblem::invalid('disposition', 'Use inline or attachment.');
        }
        $this->rateLimits->fileDownload($ownerId);
        $document = $this->documents->findOwned($id, $ownerId) ?? throw new DocumentNotFound();

        return $this->files->deliver($document->file(), $disposition);
    }
}
