<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Security;

use App\Identity\Contract\CurrentUser;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpKernel\Exception\UnauthorizedHttpException;
use Symfony\Contracts\Service\ResetInterface;

/**
 * The JWT user carries only the e-mail; this adapter resolves it to users.id once per request.
 */
final class SecurityCurrentUser implements CurrentUser, ResetInterface
{
    private ?int $id = null;

    public function __construct(
        private readonly Security $security,
        private readonly Connection $connection,
    ) {
    }

    public function userId(): int
    {
        return $this->id ??= $this->lookUp();
    }

    public function reset(): void
    {
        $this->id = null;
    }

    private function lookUp(): int
    {
        $email = $this->security->getUser()?->getUserIdentifier();
        $id = null === $email ? false : $this->connection->fetchOne('SELECT id FROM users WHERE email = ?', [$email]);
        if (!is_numeric($id)) {
            throw new UnauthorizedHttpException('Cookie', 'Unauthorized');
        }

        return (int) $id;
    }
}
