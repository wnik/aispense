<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Http;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\AsController;

/**
 * POST /api/logout: deletes the HttpOnly JWT cookie, which the browser's JavaScript cannot do.
 */
#[AsController]
final readonly class LogoutController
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
