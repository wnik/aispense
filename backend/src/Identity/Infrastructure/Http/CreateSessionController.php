<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Http;

use App\Shared\Infrastructure\Http\ApiError;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\HttpKernel\Exception\UnsupportedMediaTypeHttpException;

/**
 * POST /api/sessions: signs in. The login firewall's json_login authenticator handles every JSON
 * request to this route before it reaches a controller (204 + session cookie, 400 or 401). Only a
 * request that is not JSON gets here, and it is refused with 415.
 */
#[AsController]
#[OA\Post(
    path: '/api/sessions',
    operationId: 'createSession',
    description: 'Checks the credentials and sets the session cookie. The token is never in the body.',
    summary: 'Sign in',
    requestBody: new OA\RequestBody(
        required: true,
        content: new OA\JsonContent(
            required: ['email', 'password'],
            properties: [
                new OA\Property(property: 'email', type: 'string', minLength: 1),
                new OA\Property(property: 'password', type: 'string', format: 'password', minLength: 1),
            ],
            type: 'object',
            additionalProperties: false,
        ),
    ),
    tags: ['Sessions'],
    responses: [
        new OA\Response(
            response: 204,
            description: 'Signed in. The session cookie is set; there is no body.',
            headers: [
                new OA\Header(
                    header: 'Set-Cookie',
                    description: 'The session cookie: __Host-jwt=<JWT>; Max-Age=3600; Path=/; Secure; HttpOnly; SameSite=Strict.',
                    required: true,
                    schema: new OA\Schema(type: 'string'),
                ),
            ],
        ),
        new OA\Response(
            response: 400,
            description: 'Malformed JSON, or a missing or non-string email or password.',
            content: new OA\JsonContent(ref: ApiError::class),
        ),
        new OA\Response(
            response: 401,
            description: 'Unknown email, wrong password, or an empty email or password: message "Invalid credentials.".',
            content: new OA\JsonContent(ref: ApiError::class),
        ),
        new OA\Response(
            response: 415,
            description: 'The request body is not JSON.',
            content: new OA\JsonContent(ref: ApiError::class),
        ),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final class CreateSessionController
{
    public function __invoke(): never
    {
        throw new UnsupportedMediaTypeHttpException();
    }
}
