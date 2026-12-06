<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

/**
 * GET and POST /api/categories: the seeded two-level system taxonomy plus the user's own categories.
 */
final class CategoriesTest extends DocumentTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testTheSeededSystemTaxonomyHasTwoLevels(): void
    {
        $this->client->request('GET', '/api/categories');
        self::assertSame('no-cache, private', $this->client->getResponse()->headers->get('Cache-Control'));

        $categories = $this->categories();
        self::assertCount(56, $categories);
        $topLevel = array_filter($categories, static fn (array $category): bool => null === $category['parentId']);
        self::assertCount(18, $topLevel);
        self::assertTrue(array_all($categories, static fn (array $category): bool => $category['system']));
        $topLevelIds = array_column($topLevel, 'id');
        $seen = [];
        foreach ($categories as $category) {
            if (null !== $category['parentId']) {
                self::assertContains($category['parentId'], $topLevelIds, 'A subcategory hangs under a top-level one.');
                self::assertArrayHasKey($category['parentId'], $seen, 'Parents come before their children.');
            }
            $seen[$category['id']] = true;
        }
        foreach ([['fuel', 'transport'], ['rent', 'housing'], ['groceries', 'food'], ['medicines', 'health']] as [$name, $parent]) {
            $this->categoryId($name, $parent);
        }
        $this->categoryId('gifts');
    }

    public function testAUserAddsOwnTopLevelAndSubcategories(): void
    {
        $response = $this->send('POST', '/api/categories', ['name' => 'Hobby']);
        self::assertSame(201, $response->getStatusCode(), (string) $response->getContent());
        $hobby = $this->json($response);
        self::assertSame(['id', 'name', 'parentId', 'system'], array_keys($hobby));
        $hobbyId = $hobby['id'] ?? null;
        self::assertIsString($hobbyId);
        self::assertSame([$hobbyId, 'Hobby', null, false], array_values($hobby));
        self::assertSame('/api/categories/'.$hobbyId, $response->headers->get('Location'));

        $transport = $this->categoryId('transport');
        $bike = $this->json($this->send('POST', '/api/categories', ['name' => 'Bike service', 'parentId' => $transport]));
        self::assertSame(201, $this->client->getResponse()->getStatusCode());
        $this->send('POST', '/api/categories', ['name' => 'Models', 'parentId' => $hobbyId]);
        self::assertSame(201, $this->client->getResponse()->getStatusCode());

        $categories = $this->categories();
        self::assertCount(59, $categories);
        self::assertSame($bike['id'] ?? null, $this->categoryId('Bike service', 'transport'));
        self::assertSame(['Hobby', 'Bike service', 'Models'], array_column(\array_slice($categories, 56), 'name'), 'Own categories follow the system ones: top-level first, then subcategories, each by name.');
    }

    public function testTheSameOwnNameAgainReturnsTheExistingCategory(): void
    {
        $first = $this->json($this->send('POST', '/api/categories', ['name' => 'Hobby']));

        $again = $this->send('POST', '/api/categories', ['name' => 'Hobby']);

        self::assertSame(200, $again->getStatusCode());
        self::assertSame($first, $this->json($again));
        self::assertCount(57, $this->categories());
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function invalidCategories(): iterable
    {
        yield 'a system name at the top level' => [['name' => 'transport'], 'name'];
        yield 'empty name' => [['name' => '  '], 'name'];
        yield 'too long name' => [['name' => str_repeat('a', 51)], 'name'];
        yield 'missing name' => [[], 'name'];
        yield 'malformed parent' => [['name' => 'X', 'parentId' => 'transport'], 'parentId'];
    }

    /**
     * @param array<string, mixed> $body
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalidCategories')]
    public function testInvalidCategoriesAreRefused(array $body, string $field): void
    {
        $this->send('POST', '/api/categories', $body);

        $this->assertProblem(422, 'validation_failed', $field);
        self::assertCount(56, $this->categories());
    }

    public function testASystemSubcategoryNameIsTakenUnderItsParentOnly(): void
    {
        $this->send('POST', '/api/categories', ['name' => 'fuel', 'parentId' => $this->categoryId('transport')]);
        $this->assertProblem(422, 'validation_failed', 'name');

        $response = $this->send('POST', '/api/categories', ['name' => 'fuel', 'parentId' => $this->categoryId('housing')]);
        self::assertSame(201, $response->getStatusCode(), (string) $response->getContent());
    }

    public function testASubcategoryCannotHaveChildren(): void
    {
        $this->send('POST', '/api/categories', ['name' => 'Diesel', 'parentId' => $this->categoryId('fuel', 'transport')]);

        $this->assertProblem(422, 'validation_failed', 'parentId');
    }

    public function testAnUnknownParentIsNotFound(): void
    {
        $this->send('POST', '/api/categories', ['name' => 'X', 'parentId' => '01937a4e-0000-7000-8000-000000000000']);

        $this->assertProblem(404, 'not_found');
    }

    public function testAUserHasAtMost200OwnCategories(): void
    {
        for ($index = 1; $index <= 200; ++$index) {
            if (0 === $index % 50) {
                $this->resetUserLimit('catalog_create_user', 'anna@example.com');
            }
            $this->send('POST', '/api/categories', ['name' => 'Own '.$index]);
            self::assertSame(201, $this->client->getResponse()->getStatusCode(), (string) $this->client->getResponse()->getContent());
        }

        $this->send('POST', '/api/categories', ['name' => 'Own 201']);

        $this->assertProblem(422, 'validation_failed', 'name');
        self::assertCount(256, $this->categories());
    }

    public function testCreatingCategoriesIsRateLimited(): void
    {
        $this->exhaustUserLimit('catalog_create_user', 'anna@example.com', 60);

        $this->send('POST', '/api/categories', ['name' => 'Hobby']);

        $this->assertProblem(429, 'rate_limited');
        self::assertNotNull($this->client->getResponse()->headers->get('Retry-After'));
    }

    public function testTheListCostsTheSameQueriesWithManyOwnCategories(): void
    {
        $few = \count($this->queriesOf('/api/categories'));
        for ($index = 1; $index <= 20; ++$index) {
            $this->send('POST', '/api/categories', ['name' => 'Own '.$index]);
        }

        self::assertCount($few, $this->queriesOf('/api/categories'));
    }
}
