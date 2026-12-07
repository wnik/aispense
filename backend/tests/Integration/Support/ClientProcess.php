<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use PHPUnit\Framework\Assert;

/**
 * A client in its own PHP process (running ClientScript), so several clients can hit the
 * application at the same time, as concurrent browsers do. Its requests commit: they run
 * outside the test's rolled-back transaction, and the test bootstrap empties the test database
 * at the start of every run.
 */
final class ClientProcess
{
    private const array ENVIRONMENT = ['APP_ENV', 'APP_DEBUG', 'APP_SECRET', 'DATABASE_URL', 'APP_CACHE_DIR', 'JWT_SECRET_KEY', 'JWT_PUBLIC_KEY', 'SHELL_VERBOSITY'];

    /**
     * @param resource             $process
     * @param array<int, resource> $pipes
     */
    private function __construct(
        private $process,
        private readonly array $pipes,
    ) {
    }

    /**
     * Starts a client that signs in (creating the user first if asked) and sends the requests.
     *
     * @param array{email: string, password: string, createUser?: bool, startAt?: float, requests: list<array<string, mixed>>} $script
     */
    public static function start(array $script): self
    {
        $process = proc_open(
            [\PHP_BINARY, '-r', 'require "vendor/autoload.php"; '.ClientScript::class.'::run();'],
            [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
            $pipes,
            \dirname(__DIR__, 3),
            self::environment(),
        );
        Assert::assertIsResource($process, 'The client process cannot be started.');
        $client = new self($process, $pipes);
        fwrite($client->pipe(0), json_encode($script, \JSON_THROW_ON_ERROR));
        fclose($client->pipe(0));

        return $client;
    }

    /**
     * Runs a client to the end and returns its responses.
     *
     * @param array{email: string, password: string, createUser?: bool, startAt?: float, requests: list<array<string, mixed>>} $script
     *
     * @return list<array{status: int, headers: array<string, string>, body: string}>
     */
    public static function run(array $script): array
    {
        return self::start($script)->responses();
    }

    /**
     * Waits for the client to finish and returns its responses, in the order of its requests.
     *
     * @return list<array{status: int, headers: array<string, string>, body: string}>
     */
    public function responses(): array
    {
        $output = (string) stream_get_contents($this->pipe(1));
        $errors = (string) stream_get_contents($this->pipe(2));
        fclose($this->pipe(1));
        fclose($this->pipe(2));
        $exitCode = proc_close($this->process);
        Assert::assertSame(0, $exitCode, 'The client process failed: '.$errors.$output);
        $responses = json_decode($output, true, flags: \JSON_THROW_ON_ERROR);
        Assert::assertIsArray($responses);

        /** @var list<array{status: int, headers: array<string, string>, body: string}> $responses */
        return $responses;
    }

    /**
     * An upload request of a client script.
     *
     * @return array{method: string, uri: string, upload: array{content: string, name: string, key: string}}
     */
    public static function upload(string $content, string $name, string $idempotencyKey): array
    {
        return ['method' => 'POST', 'uri' => '/api/documents', 'upload' => ['content' => base64_encode($content), 'name' => $name, 'key' => $idempotencyKey]];
    }

    /**
     * The process's stdin (0), stdout (1) or stderr (2).
     *
     * @return resource
     */
    private function pipe(int $number)
    {
        return $this->pipes[$number] ?? Assert::fail(\sprintf('The client process has no pipe %d.', $number));
    }

    /**
     * The settings of the test kernel, as the PHPUnit configuration and the test bootstrap set them.
     *
     * @return array<string, string>
     */
    private static function environment(): array
    {
        $environment = getenv();
        foreach (self::ENVIRONMENT as $name) {
            $value = $_SERVER[$name] ?? $_ENV[$name] ?? null;
            if (\is_string($value)) {
                $environment[$name] = $value;
            }
        }

        return $environment;
    }
}
