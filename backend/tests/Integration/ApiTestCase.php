<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * Base for integration tests: the real kernel, HTTP stack, security and MySQL database.
 * Each test runs in a transaction that is rolled back (DAMA), so tests stay independent.
 */
abstract class ApiTestCase extends WebTestCase
{
    protected const string JWT_COOKIE = '__Host-jwt';
    protected const string PASSWORD = 'correct horse battery';

    protected KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        // The session cookie is Secure: the browser sends it over HTTPS only.
        $this->client->setServerParameter('HTTPS', 'on');
    }

    /**
     * Runs app:users:create, the same command operators use, with the password on stdin.
     */
    protected function runCreateUser(string $email, string $password): CommandTester
    {
        $kernel = $this->client->getKernel();
        $tester = new CommandTester((new Application($kernel))->find('app:users:create'));
        $tester->setInputs([$password]);
        $tester->execute(['email' => $email]);

        return $tester;
    }

    protected function createUser(string $email): void
    {
        self::assertSame(0, $this->runCreateUser($email, self::PASSWORD)->getStatusCode());
    }

    protected function signIn(string $email, string $password = self::PASSWORD): Response
    {
        $this->client->jsonRequest('POST', '/api/login_check', ['email' => $email, 'password' => $password]);

        return $this->client->getResponse();
    }

    protected function jwtCookie(Response $response): ?Cookie
    {
        foreach ($response->headers->getCookies() as $cookie) {
            if (self::JWT_COOKIE === $cookie->getName()) {
                return $cookie;
            }
        }

        return null;
    }

    /**
     * @return array<mixed>
     */
    protected function json(Response $response): array
    {
        $data = json_decode((string) $response->getContent(), true, flags: \JSON_THROW_ON_ERROR);
        self::assertIsArray($data);

        return $data;
    }
}
