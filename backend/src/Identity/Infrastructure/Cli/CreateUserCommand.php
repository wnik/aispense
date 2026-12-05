<?php

declare(strict_types=1);

namespace App\Identity\Infrastructure\Cli;

use App\Identity\Infrastructure\Security\User;
use Doctrine\ORM\EntityManagerInterface;
use InvalidArgumentException;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\StreamableInputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;

/**
 * Creates a user who can sign in. The password is read from standard input, so it never
 * appears in the process list or the shell history:
 *
 *     printf '%s\n' "$PASSWORD" | bin/console app:users:create anna@example.com
 */
#[AsCommand(name: 'app:users:create', description: 'Creates a user; reads the password from standard input.')]
final class CreateUserCommand extends Command
{
    private const int MIN_PASSWORD_LENGTH = 8;

    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly PasswordHasherFactoryInterface $hasherFactory,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addArgument('email', InputArgument::REQUIRED, 'The e-mail address the user signs in with.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $email = $input->getArgument('email');
        if (!\is_string($email)) {
            throw new InvalidArgumentException('The e-mail address is required.');
        }
        $password = $this->readPassword($input);

        try {
            $this->assertCanCreate($email, $password);
            $hash = $this->hasherFactory->getPasswordHasher(User::class)->hash($password);
            $this->entityManager->persist(new User($email, $hash));
            $this->entityManager->flush();
        } catch (InvalidArgumentException $e) {
            $output->writeln(\sprintf('<error>%s</error>', $e->getMessage()));

            return Command::FAILURE;
        }

        $output->writeln(\sprintf('Created user %s.', $email));

        return Command::SUCCESS;
    }

    private function readPassword(InputInterface $input): string
    {
        $stream = $input instanceof StreamableInputInterface ? $input->getStream() : null;
        $line = fgets($stream ?? \STDIN);

        return false === $line ? '' : rtrim($line, "\r\n");
    }

    private function assertCanCreate(string $email, string $password): void
    {
        if (mb_strlen($password) < self::MIN_PASSWORD_LENGTH) {
            throw new InvalidArgumentException(\sprintf('The password must have at least %d characters.', self::MIN_PASSWORD_LENGTH));
        }
        if (null !== $this->entityManager->getRepository(User::class)->findOneBy(['email' => $email])) {
            throw new InvalidArgumentException('A user with this e-mail address already exists.');
        }
    }
}
