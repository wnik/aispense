<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\ApiDocs;

use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/docs/openapi.json: the generated OpenAPI document. Dev only.
 */
#[AsController]
final readonly class OpenApiDocumentController
{
    public function __construct(private OpenApiDocumentFactory $documentFactory)
    {
    }

    public function __invoke(): JsonResponse
    {
        return JsonResponse::fromJsonString($this->documentFactory->create());
    }
}
