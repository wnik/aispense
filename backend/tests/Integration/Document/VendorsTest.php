<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

/**
 * GET and POST /api/vendors: the user's sellers, deduplicated by tax id or else by name.
 */
final class VendorsTest extends DocumentTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->signInAsNewUser('anna@example.com');
    }

    public function testAVendorIsCreatedWithANormalisedNip(): void
    {
        $address = ['street' => 'ul. Żniwna 5', 'postalCode' => '62-025', 'city' => 'Kostrzyn', 'country' => 'PL'];

        $response = $this->send('POST', '/api/vendors', ['name' => 'Jeronimo Martins', 'taxId' => 'PL 779-10-11-327', 'address' => $address]);

        self::assertSame(201, $response->getStatusCode(), (string) $response->getContent());
        $vendor = $this->json($response);
        self::assertSame(['Jeronimo Martins', '7791011327', $address], [$vendor['name'] ?? null, $vendor['taxId'] ?? null, $vendor['address'] ?? null]);
    }

    public function testAWrongNipCheckDigitIsRefused(): void
    {
        $this->send('POST', '/api/vendors', ['name' => 'Shop', 'taxId' => '7791011328']);

        $this->assertProblem(422, 'validation_failed', 'taxId');
    }

    /**
     * @return iterable<string, array{array<string, mixed>, string}>
     */
    public static function invalidVendors(): iterable
    {
        yield 'missing name' => [['taxId' => null], 'name'];
        yield 'empty name' => [['name' => ' '], 'name'];
        yield 'too long name' => [['name' => str_repeat('a', 201)], 'name'];
        yield 'tax id with symbols' => [['name' => 'Shop', 'taxId' => 'DE#123'], 'taxId'];
        yield 'country not as a two-letter code' => [['name' => 'Shop', 'address' => ['country' => 'Polska']], 'address.country'];
    }

    /**
     * @param array<string, mixed> $body
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('invalidVendors')]
    public function testInvalidVendorsAreRefused(array $body, string $field): void
    {
        $this->send('POST', '/api/vendors', $body);

        $this->assertProblem(422, 'validation_failed', $field);
    }

    public function testTheSameTaxIdOrTheSameNameWithoutOneIsTheSameVendor(): void
    {
        $byTaxId = $this->vendorId('Biedronka', '7791011327');
        $sameTaxId = $this->send('POST', '/api/vendors', ['name' => 'Biedronka sklep 123', 'taxId' => '779-101-13-27']);
        self::assertSame(200, $sameTaxId->getStatusCode());
        self::assertSame($byTaxId, $this->json($sameTaxId)['id'] ?? null);

        $byName = $this->vendorId('Żabka');
        $sameName = $this->send('POST', '/api/vendors', ['name' => '  żabka ']);
        self::assertSame(200, $sameName->getStatusCode());
        self::assertSame($byName, $this->json($sameName)['id'] ?? null);

        $this->client->request('GET', '/api/vendors');
        self::assertIsArray($this->json($this->client->getResponse())['items'] ?? null);
        self::assertCount(2, $this->json($this->client->getResponse())['items']);
    }

    public function testVendorsAreSearchedByNamePrefixInPages(): void
    {
        foreach (['Lidl Polska', 'Lewiatan', 'Leroy Merlin', 'Orlen', 'Lotos'] as $name) {
            $this->vendorId($name);
        }

        $this->client->request('GET', '/api/vendors?q=l&limit=2');
        $first = $this->json($this->client->getResponse());
        self::assertIsString($first['nextCursor'] ?? null);
        $this->client->request('GET', '/api/vendors?q=l&limit=2&cursor='.$first['nextCursor']);
        $second = $this->json($this->client->getResponse());
        self::assertIsArray($first['items'] ?? null);
        self::assertIsArray($second['items'] ?? null);
        self::assertSame(['Leroy Merlin', 'Lewiatan', 'Lidl Polska', 'Lotos'], [...array_column($first['items'], 'name'), ...array_column($second['items'], 'name')]);
        self::assertNull($second['nextCursor'] ?? null);
        $entry = $first['items'][0] ?? null;
        self::assertIsArray($entry);
        self::assertSame(['id', 'name', 'taxId'], array_keys($entry));
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function invalidSearches(): iterable
    {
        yield 'too long query' => ['q='.str_repeat('a', 201), 'q'];
        yield 'limit too large' => ['limit=21', 'limit'];
        yield 'bad cursor' => ['cursor=abc', 'cursor'];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidSearches')]
    public function testInvalidSearchesAreRefused(string $query, string $field): void
    {
        $this->client->request('GET', '/api/vendors?'.$query);

        $this->assertProblem(422, 'validation_failed', $field);
    }

    public function testAnotherUsersVendorsAreNeitherListedNorMerged(): void
    {
        $annas = $this->vendorId('Biedronka', '7791011327');
        $this->signInAsNewUser('bob@example.com');

        $response = $this->send('POST', '/api/vendors', ['name' => 'Biedronka', 'taxId' => '7791011327']);

        self::assertSame(201, $response->getStatusCode());
        self::assertNotSame($annas, $this->json($response)['id'] ?? null);
        $this->client->request('GET', '/api/vendors');
        $items = $this->json($this->client->getResponse())['items'] ?? null;
        self::assertIsArray($items);
        self::assertSame([$this->json($response)['id'] ?? null], array_column($items, 'id'));
    }

    public function testTheSearchUsesTheNameIndexWithAConstantQueryCount(): void
    {
        $this->vendorId('Lidl');
        $few = \count($this->queriesOf('/api/vendors?q=li'));
        for ($index = 1; $index <= 10; ++$index) {
            $this->vendorId('Lidl '.$index);
        }

        $queries = $this->queriesOf('/api/vendors?q=li');

        self::assertCount($few, $queries);
        $search = array_values(array_filter($queries, static fn (array $query): bool => str_contains($query['sql'], 'FROM vendors')));
        self::assertCount(1, $search);
        foreach ($search as $statement) {
            self::assertSame(['vendors' => 'idx_vendors_owner_name_key'], $this->explain($statement));
        }
    }
}
