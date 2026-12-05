<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Http;

use OpenApi\Attributes as OA;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * DELETE /api/sessions/current: signs out by deleting the HttpOnly session cookie, which the
 * browser's JavaScript cannot do. Without a session the firewall answers 401.
 */
#[AsController]
#[OA\Delete(
    path: '/api/sessions/current',
    operationId: 'deleteCurrentSession',
    description: 'Clears the session cookie. The token is stateless, so no server state changes.',
    summary: 'Sign out',
    security: [['sessionCookie' => []]],
    tags: ['Sessions'],
    responses: [
        new OA\Response(
            response: 204,
            description: 'Signed out. The session cookie is cleared; there is no body.',
            headers: [
                new OA\Header(
                    header: 'Set-Cookie',
                    description: 'Clears the session cookie: __Host-jwt=deleted; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict.',
                    required: true,
                    schema: new OA\Schema(type: 'string'),
                ),
            ],
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final readonly class DeleteCurrentSessionController
{
    public function __construct(
        #[Autowire(param: 'app.jwt_cookie')]
        private string $cookieName,
    ) {
    }

    public function __invoke(): Response
    {
        $response = new Response(status: Response::HTTP_NO_CONTENT);
        $response->headers->clearCookie(
            $this->cookieName,
            path: '/',
            secure: true,
            httpOnly: true,
            sameSite: Cookie::SAMESITE_STRICT,
        );

        return $response;
    }
}
