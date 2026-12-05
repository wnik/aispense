<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Http;

use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * GET /api/users/me: the identity of the signed-in user.
 *
 * The JWT firewall authenticates a database-less JWT user, so the email claim is the identity.
 * Unauthenticated requests never reach this controller: the firewall answers 401.
 */
#[AsController]
#[OA\Get(
    path: '/api/users/me',
    operationId: 'showCurrentUser',
    description: 'The user identified by the session cookie.',
    summary: 'Signed-in user',
    security: [['sessionCookie' => []]],
    tags: ['Users'],
    responses: [
        new OA\Response(
            response: 200,
            description: 'The signed-in user.',
            content: new OA\JsonContent(
                required: ['email', 'roles'],
                properties: [
                    new OA\Property(property: 'email', type: 'string'),
                    new OA\Property(property: 'roles', type: 'array', items: new OA\Items(type: 'string')),
                ],
                type: 'object',
                additionalProperties: false,
            ),
        ),
        new OA\Response(ref: '#/components/responses/Unauthorized', response: 401),
        new OA\Response(ref: '#/components/responses/InternalServerError', response: 500),
    ],
)]
final class ShowCurrentUserController
{
    public function __invoke(#[CurrentUser] UserInterface $user): JsonResponse
    {
        return new JsonResponse([
            'email' => $user->getUserIdentifier(),
            'roles' => $user->getRoles(),
        ]);
    }
}
