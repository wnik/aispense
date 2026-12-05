<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\ApiDocs;

use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * GET /api/docs: Swagger UI for the OpenAPI document. Every asset is served under /api/docs, so
 * the page loads nothing from another origin and uses no online validator. Dev only.
 */
#[AsController]
final class SwaggerUiController
{
    private const string PAGE = <<<'HTML'
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>aispense API</title>
            <link rel="icon" href="data:,">
            <link rel="stylesheet" href="/api/docs/assets/swagger-ui.css">
        </head>
        <body>
            <div id="swagger-ui"></div>
            <script src="/api/docs/assets/swagger-ui-bundle.js"></script>
            <script>
                window.ui = SwaggerUIBundle({url: '/api/docs/openapi.json', dom_id: '#swagger-ui', validatorUrl: null});
            </script>
        </body>
        </html>
        HTML;

    public function __invoke(): Response
    {
        return new Response(self::PAGE, Response::HTTP_OK, ['Content-Type' => 'text/html; charset=UTF-8']);
    }
}
