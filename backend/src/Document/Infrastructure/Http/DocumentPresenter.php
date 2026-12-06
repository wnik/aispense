<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\DocumentDetailQuery;
use App\Document\Domain\Document\DocumentNotFound;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * The one Document representation: every endpoint that answers with a document renders it here
 * from the detail read model, so reads and writes show the same shape.
 */
final readonly class DocumentPresenter
{
    public function __construct(private DocumentDetailQuery $documents)
    {
    }

    /**
     * @param array<string, string> $headers
     */
    public function present(int $ownerId, string $documentId, int $status = Response::HTTP_OK, array $headers = []): JsonResponse
    {
        $document = $this->documents->find($ownerId, $documentId) ?? throw new DocumentNotFound();

        return new JsonResponse($document, $status, $headers);
    }
}
