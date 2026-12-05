<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Http;

use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * GET /api/me: the identity of the authenticated user.
 *
 * The JWT firewall authenticates a database-less JWT user, so the email claim is the identity.
 * Unauthenticated requests never reach this controller: the firewall answers 401.
 */
#[AsController]
final class MeController
{
    public function __invoke(#[CurrentUser] UserInterface $user): JsonResponse
    {
        return new JsonResponse([
            'email' => $user->getUserIdentifier(),
            'roles' => $user->getRoles(),
        ]);
    }
}
