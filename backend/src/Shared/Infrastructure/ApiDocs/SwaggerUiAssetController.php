<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\ApiDocs;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * GET /api/docs/assets/{file}: the Swagger UI files from the swagger-api/swagger-ui package. The
 * route requirement and the map below are an allow-list, so no other file can be read. Dev only.
 */
#[AsController]
final readonly class SwaggerUiAssetController
{
    private const array CONTENT_TYPES = [
        'swagger-ui-bundle.js' => 'application/javascript',
        'swagger-ui.css' => 'text/css',
    ];

    public function __construct(
        #[Autowire('%kernel.project_dir%/vendor/swagger-api/swagger-ui/dist')]
        private string $distributionDirectory,
    ) {
    }

    public function __invoke(string $file): BinaryFileResponse
    {
        $contentType = self::CONTENT_TYPES[$file] ?? null;
        if (null === $contentType) {
            throw new NotFoundHttpException();
        }

        return new BinaryFileResponse(
            $this->distributionDirectory.'/'.$file,
            headers: ['Content-Type' => $contentType],
        );
    }
}
