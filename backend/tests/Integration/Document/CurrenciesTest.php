<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

/**
 * GET /api/currencies: the ISO 4217 currencies with their minor units, cacheable per user.
 */
final class CurrenciesTest extends DocumentTestCase
{
    public function testCurrenciesCarryTheirMinorDigitsAndMayBeCached(): void
    {
        $this->signInAsNewUser('anna@example.com');

        $this->client->request('GET', '/api/currencies');

        $response = $this->client->getResponse();
        self::assertSame(200, $response->getStatusCode());
        self::assertSame('max-age=86400, private', $response->headers->get('Cache-Control'));
        $items = $this->json($response)['items'] ?? null;
        self::assertIsArray($items);
        $digits = array_column($items, 'minorDigits', 'code');
        self::assertSame(2, $digits['PLN'] ?? null);
        self::assertSame(2, $digits['EUR'] ?? null);
        self::assertSame(0, $digits['JPY'] ?? null);
        self::assertSame(3, $digits['KWD'] ?? null);
        self::assertSame(3, $digits['BHD'] ?? null);
    }
}
