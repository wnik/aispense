<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\OpenApi;

use App\Shared\Infrastructure\Http\ApiError;
use OpenApi\Attributes as OA;

/**
 * The root of the OpenAPI document: version, info and the error responses every operation can
 * return. Each context describes its own operations on its own controllers.
 */
#[OA\OpenApi(
    openapi: '3.1.0',
    info: new OA\Info(
        version: '1.0.0',
        description: 'REST API of aispense. Authentication is the session cookie set by POST /api/sessions. Every error body is an ApiError.',
        title: 'aispense API',
    ),
    servers: [new OA\Server(url: '/')],
    components: new OA\Components(
        responses: [
            new OA\Response(
                response: 'Unauthorized',
                description: 'No valid session cookie: missing, invalid or expired.',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'NotFound',
                description: 'No resource at this path.',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'MethodNotAllowed',
                description: 'The path exists but does not support this method.',
                headers: [
                    new OA\Header(
                        header: 'Allow',
                        description: 'The methods the path supports.',
                        required: true,
                        schema: new OA\Schema(type: 'string'),
                    ),
                ],
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'InternalServerError',
                description: 'An unexpected error. The body never reveals its cause.',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
        ],
    ),
)]
final class ApiDefinition
{
}
