<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Security;

use Doctrine\ORM\Mapping as ORM;
use InvalidArgumentException;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;

/**
 * The account used to sign in (POST /api/login_check): a security adapter, not a domain entity.
 */
#[ORM\Entity]
#[ORM\Table(name: 'users')]
class User implements UserInterface, PasswordAuthenticatedUserInterface
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 180, unique: true)]
    private string $email;

    #[ORM\Column(length: 255)]
    private string $password;

    /**
     * @param string $passwordHash a hash from the password hasher, never a plain password
     */
    public function __construct(string $email, string $passwordHash)
    {
        if (false === filter_var($email, \FILTER_VALIDATE_EMAIL)) {
            throw new InvalidArgumentException('The email address is not valid.');
        }
        if ('' === $passwordHash) {
            throw new InvalidArgumentException('The password hash must not be empty.');
        }
        $this->email = $email;
        $this->password = $passwordHash;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPassword(): string
    {
        return $this->password;
    }

    /**
     * @return list<string>
     */
    public function getRoles(): array
    {
        return ['ROLE_USER'];
    }

    public function getUserIdentifier(): string
    {
        if ('' === $this->email) {
            throw new InvalidArgumentException('A user must have an email address.');
        }

        return $this->email;
    }

    /**
     * Required by UserInterface in Symfony 7; no plain credentials are stored on this object.
     */
    public function eraseCredentials(): void
    {
    }
}
