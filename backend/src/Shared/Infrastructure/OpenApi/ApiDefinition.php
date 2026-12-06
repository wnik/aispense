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
                response: 'Forbidden',
                description: 'A state-changing request that did not come from the application origin (reason cross_origin_request).',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'Conflict',
                description: 'The request conflicts with the current state of the resource.',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'PayloadTooLarge',
                description: 'The request body or the file is larger than allowed.',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'UnsupportedMediaType',
                description: 'The file content is not one of the supported types.',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'UnprocessableEntity',
                description: 'The input breaks a rule; violations name each field (reason validation_failed).',
                content: new OA\JsonContent(ref: ApiError::class),
            ),
            new OA\Response(
                response: 'TooManyRequests',
                description: 'The rate limit is exhausted (reason rate_limited).',
                headers: [
                    new OA\Header(
                        header: 'Retry-After',
                        description: 'Seconds to wait before retrying.',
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
