<?php

declare(strict_types=1);

namespace App\Tests\Integration;

use App\Tests\Integration\Support\QueryLog;
use App\Tests\Integration\Support\SampleFiles;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie as BrowserCookie;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Filesystem\Filesystem;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Uid\Uuid;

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

    protected function tearDown(): void
    {
        // Stored files are not part of the rolled-back transaction: empty the test folder.
        (new Filesystem())->remove($this->documentsDir());
        parent::tearDown();
        // PHPUnit keeps finished test objects until the run ends: empty the client's history (it
        // holds every request of the test) and the recorded queries, so memory stays bounded.
        $this->client->restart();
        QueryLog::reset();
    }

    protected function documentsDir(): string
    {
        $directory = static::getContainer()->getParameter('app.documents_dir');
        self::assertIsString($directory);

        return $directory;
    }

    /**
     * Creates a user with app:users:create and signs the client in as that user.
     */
    protected function signInAsNewUser(string $email): void
    {
        $this->createUser($email);
        self::assertSame(204, $this->signIn($email)->getStatusCode());
    }

    /**
     * Uploads one file as a browser would (multipart, same origin) and returns the response.
     *
     * @param array<string, string> $fields
     */
    protected function upload(string $content, string $clientName = 'receipt.png', ?string $idempotencyKey = null, array $fields = []): Response
    {
        $server = ['HTTP_SEC_FETCH_SITE' => 'same-origin'];
        $server['HTTP_IDEMPOTENCY_KEY'] = $idempotencyKey ?? Uuid::v4()->toRfc4122();
        $this->client->request('POST', '/api/documents', $fields, ['file' => SampleFiles::uploaded($content, $clientName)], $server);

        return $this->client->getResponse();
    }

    /**
     * Uploads a file that must be accepted and returns the new document's id.
     */
    protected function uploadDocument(string $content, string $clientName = 'receipt.png', string $kind = 'receipt'): string
    {
        $response = $this->upload($content, $clientName, null, ['kind' => $kind]);
        self::assertSame(201, $response->getStatusCode(), (string) $response->getContent());
        $id = $this->json($response)['id'] ?? null;
        self::assertIsString($id);

        return $id;
    }

    /**
     * Sends a JSON request and returns the response.
     *
     * @param array<mixed> $body
     */
    protected function send(string $method, string $uri, array $body = []): Response
    {
        $this->client->jsonRequest($method, $uri, $body);

        return $this->client->getResponse();
    }

    /**
     * The response is an API error with this status and reason; with $field, one of its
     * violations names that field. Returns the decoded body.
     *
     * @return array<mixed>
     */
    protected function assertProblem(int $status, string $reason, ?string $field = null, ?Response $response = null): array
    {
        $response ??= $this->client->getResponse();
        self::assertSame($status, $response->getStatusCode(), (string) $response->getContent());
        self::assertSame('application/json', $response->headers->get('Content-Type'));
        $body = $this->json($response);
        self::assertSame($status, $body['code'] ?? null);
        self::assertSame($reason, $body['reason'] ?? null);
        if (null !== $field) {
            $violations = $body['violations'] ?? [];
            self::assertIsArray($violations);
            self::assertContains($field, array_column($violations, 'field'), (string) $response->getContent());
        }

        return $body;
    }

    /**
     * Runs a console command of the application and returns the tester.
     *
     * @param array<string, mixed> $input
     */
    protected function runCommand(string $name, array $input = []): CommandTester
    {
        $tester = new CommandTester((new Application($this->client->getKernel()))->find($name));
        $tester->execute($input);

        return $tester;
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
        $this->client->jsonRequest('POST', '/api/sessions', ['email' => $email, 'password' => $password]);

        return $this->client->getResponse();
    }

    /**
     * Makes this token the client's only session cookie, as a browser would send it.
     */
    protected function useSessionToken(string $token): void
    {
        $this->client->getCookieJar()->clear();
        $this->client->getCookieJar()->set(
            new BrowserCookie(self::JWT_COOKIE, $token, path: '/', secure: true, httponly: true, samesite: 'strict'),
        );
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
     * The response (by default the client's last one) is the API error shape {"code", "message"}
     * for this status, as JSON.
     */
    protected function assertErrorJson(int $status, ?Response $response = null): void
    {
        $response ??= $this->client->getResponse();
        self::assertSame($status, $response->getStatusCode(), (string) $response->getContent());
        self::assertSame('application/json', $response->headers->get('Content-Type'));
        $body = $this->json($response);
        self::assertSame(['code', 'message'], array_keys($body));
        self::assertSame($status, $body['code'] ?? null);
        self::assertIsString($body['message'] ?? null);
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
