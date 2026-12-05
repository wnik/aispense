<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Security;

use OpenApi\Attributes as OA;

/**
 * The cookie that carries the session JWT: HttpOnly, Secure, SameSite=Strict, Path=/ (the __Host-
 * prefix makes the browser enforce Secure, Path=/ and no Domain). Single owner of its name: the
 * container parameter app.jwt_cookie and the OpenAPI security scheme both read NAME.
 */
#[OA\SecurityScheme(
    securityScheme: 'sessionCookie',
    type: 'apiKey',
    description: 'The session JWT in an HttpOnly, Secure, SameSite=Strict cookie, set by POST /api/sessions and cleared by DELETE /api/sessions/current. Never sent in a header, URL or body.',
    name: self::NAME,
    in: 'cookie',
)]
final class SessionCookie
{
    public const string NAME = '__Host-jwt';
}
