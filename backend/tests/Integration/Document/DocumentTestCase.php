<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\ApiTestCase;
use App\Tests\Integration\Support\QueryLog;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\LimiterInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * Integration tests of the Document context: helpers that prepare data through the API.
 */
abstract class DocumentTestCase extends ApiTestCase
{
    /**
     * The id of a category the signed-in user can see, found by name (and parent name).
     */
    protected function categoryId(string $name, ?string $parentName = null): string
    {
        $categories = $this->categories();
        $parentId = null === $parentName ? null : $this->findCategory($categories, $parentName, null)['id'];

        return $this->findCategory($categories, $name, $parentId)['id'];
    }

    /**
     * @return list<array{id: string, name: string, parentId: ?string, system: bool}>
     */
    protected function categories(): array
    {
        $this->client->request('GET', '/api/categories');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);

        /** @var list<array{id: string, name: string, parentId: ?string, system: bool}> $items */
        return $items;
    }

    protected function vendorId(string $name, ?string $taxId = null): string
    {
        $response = $this->send('POST', '/api/vendors', ['name' => $name, 'taxId' => $taxId]);
        self::assertContains($response->getStatusCode(), [200, 201], (string) $response->getContent());
        $id = $this->json($response)['id'] ?? null;
        self::assertIsString($id);

        return $id;
    }

    /**
     * Completes a document with valid details; $details overrides single fields.
     *
     * @param array<string, string|null> $details
     */
    protected function completeDetails(string $documentId, array $details = []): Response
    {
        return $this->send('PUT', '/api/documents/'.$documentId.'/details', $details + [
            'amount' => '12.50',
            'currency' => 'PLN',
            'expenseDate' => '2026-11-30',
            'vendorId' => $this->vendorId('Biedronka'),
            'categoryId' => $this->categoryId('groceries', 'food'),
        ]);
    }

    /**
     * @return array<mixed>
     */
    protected function document(string $documentId): array
    {
        $this->client->request('GET', '/api/documents/'.$documentId);
        $response = $this->client->getResponse();
        self::assertSame(200, $response->getStatusCode(), (string) $response->getContent());

        return $this->json($response);
    }

    /**
     * Sends a request (a JSON body for other methods than GET) that must succeed with 200 and
     * returns the data queries it ran (counted by the QueryLog middleware).
     *
     * @param array<mixed> $body
     *
     * @return list<array{sql: string, params: array<int|string, mixed>}>
     */
    protected function queriesOf(string $uri, string $method = 'GET', array $body = []): array
    {
        QueryLog::reset();
        if ('GET' === $method) {
            $this->client->request('GET', $uri);
        } else {
            $this->client->jsonRequest($method, $uri, $body);
        }
        self::assertSame(200, $this->client->getResponse()->getStatusCode(), (string) $this->client->getResponse()->getContent());

        return QueryLog::statements();
    }

    /**
     * The indexes MySQL chooses for one recorded query, per table alias (EXPLAIN).
     *
     * @param array{sql: string, params: array<int|string, mixed>} $statement
     *
     * @return array<string, string|null>
     */
    protected function explain(array $statement): array
    {
        return array_map(static fn (array $access): ?string => $access['key'], $this->plan($statement));
    }

    /**
     * The access MySQL chooses for one recorded query, per table alias (EXPLAIN): the index and
     * the access type (ALL is a full scan).
     *
     * @param array{sql: string, params: array<int|string, mixed>} $statement
     *
     * @return array<string, array{key: string|null, type: string|null}>
     */
    protected function plan(array $statement): array
    {
        $plan = [];
        foreach ($this->connection()->fetchAllAssociative('EXPLAIN '.$statement['sql'], array_values($statement['params'])) as $row) {
            $table = $row['table'] ?? null;
            $key = $row['key'] ?? null;
            $type = $row['type'] ?? null;
            self::assertIsString($table);
            $plan[$table] = ['key' => \is_string($key) ? $key : null, 'type' => \is_string($type) ? $type : null];
        }

        return $plan;
    }

    /**
     * No stored table of the recorded query is read by a full scan. Reading a derived table
     * (<derivedN>, <unionN>) is reading the query's own bounded intermediate result, not a table.
     *
     * @param array{sql: string, params: array<int|string, mixed>} $statement
     */
    protected function assertNoFullScan(array $statement): void
    {
        foreach ($this->plan($statement) as $table => $access) {
            if (str_starts_with($table, '<')) {
                continue;
            }
            self::assertNotSame('ALL', $access['type'], \sprintf('Full scan of "%s" in: %s', $table, $statement['sql']));
        }
    }

    /**
     * Uses up a rate limit of the signed-in user, as a burst of earlier requests would.
     */
    protected function exhaustUserLimit(string $limiter, string $email, int $tokens): void
    {
        $this->userLimiter($limiter, $email)->consume($tokens);
    }

    /**
     * Starts a fresh rate-limit window for the user, as if a minute had passed.
     */
    protected function resetUserLimit(string $limiter, string $email): void
    {
        $this->userLimiter($limiter, $email)->reset();
    }

    private function userLimiter(string $limiter, string $email): LimiterInterface
    {
        $userId = $this->connection()->fetchOne('SELECT id FROM users WHERE email = ?', [$email]);
        self::assertIsNumeric($userId);
        $factory = static::getContainer()->get('test.limiter.'.$limiter);
        self::assertInstanceOf(RateLimiterFactoryInterface::class, $factory);

        return $factory->create('user-'.$userId);
    }

    protected function connection(): Connection
    {
        $connection = static::getContainer()->get('doctrine.dbal.default_connection');
        self::assertInstanceOf(Connection::class, $connection);

        return $connection;
    }

    /**
     * @param list<array{id: string, name: string, parentId: ?string, system: bool}> $categories
     *
     * @return array{id: string, name: string, parentId: ?string, system: bool}
     */
    private function findCategory(array $categories, string $name, ?string $parentId): array
    {
        foreach ($categories as $category) {
            if ($name === $category['name'] && $parentId === $category['parentId']) {
                return $category;
            }
        }
        self::fail(\sprintf('No category "%s".', $name));
    }
}
