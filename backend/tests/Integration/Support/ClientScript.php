<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use App\Kernel;
use RuntimeException;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpFoundation\Response;

/**
 * The program of a client process (see ClientProcess): it boots its own test kernel, so its
 * requests run outside the test's rolled-back transaction and commit like a real client's, and
 * sends a script of requests read from stdin. It prints one JSON line with every response.
 *
 * Script: {"email", "password", "createUser": bool, "startAt": ?float (unix time to start the
 * requests at, to line up concurrent clients), "requests": [{"method", "uri", "json"?: object,
 * "upload"?: {"content": base64, "name", "key"}}]}.
 */
final class ClientScript
{
    public static function run(): void
    {
        $script = json_decode((string) stream_get_contents(\STDIN), true, flags: \JSON_THROW_ON_ERROR);
        if (!\is_array($script)) {
            throw new RuntimeException('The client script is not a JSON object.');
        }
        $email = self::text($script, 'email');
        $password = self::text($script, 'password');
        $kernel = new Kernel('test', true);
        if (true === ($script['createUser'] ?? false)) {
            $tester = new CommandTester((new Application($kernel))->find('app:users:create'));
            $tester->setInputs([$password]);
            if (0 !== $tester->execute(['email' => $email])) {
                throw new RuntimeException('The user cannot be created: '.$tester->getDisplay());
            }
        }
        $client = new KernelBrowser($kernel);
        $client->setServerParameter('HTTPS', 'on');
        $client->jsonRequest('POST', '/api/sessions', ['email' => $email, 'password' => $password]);
        if (204 !== $client->getResponse()->getStatusCode()) {
            throw new RuntimeException('The client cannot sign in.');
        }
        $startAt = $script['startAt'] ?? null;
        if (\is_float($startAt) || \is_int($startAt)) {
            usleep(max(0, (int) (($startAt - microtime(true)) * 1_000_000)));
        }
        $requests = $script['requests'] ?? [];
        $responses = [];
        foreach (\is_array($requests) ? $requests : [] as $request) {
            $responses[] = self::response(self::send($client, \is_array($request) ? $request : []));
        }
        echo json_encode($responses, \JSON_THROW_ON_ERROR), "\n";
    }

    /**
     * @param array<mixed> $request
     */
    private static function send(KernelBrowser $client, array $request): Response
    {
        $method = self::text($request, 'method');
        $uri = self::text($request, 'uri');
        $upload = $request['upload'] ?? null;
        if (\is_array($upload)) {
            $file = SampleFiles::uploaded((string) base64_decode(self::text($upload, 'content'), true), self::text($upload, 'name'));
            $client->request($method, $uri, ['kind' => 'receipt'], ['file' => $file], [
                'HTTP_SEC_FETCH_SITE' => 'same-origin',
                'HTTP_IDEMPOTENCY_KEY' => self::text($upload, 'key'),
            ]);

            return $client->getResponse();
        }
        $json = $request['json'] ?? [];
        $client->jsonRequest($method, $uri, \is_array($json) ? $json : []);

        return $client->getResponse();
    }

    /**
     * @return array{status: int, headers: array<string, string>, body: string}
     */
    private static function response(Response $response): array
    {
        $headers = [];
        foreach ($response->headers->all() as $name => $values) {
            $headers[(string) $name] = implode(', ', array_map(strval(...), $values));
        }

        return ['status' => $response->getStatusCode(), 'headers' => $headers, 'body' => (string) $response->getContent()];
    }

    /**
     * @param array<mixed> $values
     */
    private static function text(array $values, string $key): string
    {
        $value = $values[$key] ?? null;
        if (!\is_string($value)) {
            throw new RuntimeException(\sprintf('The client script has no "%s".', $key));
        }

        return $value;
    }
}
