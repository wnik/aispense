<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Shared\Domain\UuidFormat;
use App\Shared\Infrastructure\Http\ApiProblem;
use JsonException;

/**
 * The opaque keyset cursors of the list endpoints: base64url of a small versioned JSON object.
 * A cursor that does not decode, or that belongs to another filter, is a violation of "cursor".
 */
final class ListCursor
{
    private const int VERSION = 1;

    public static function forDocument(string $lastId, ?int $status): string
    {
        return self::encode(['v' => self::VERSION, 'id' => $lastId, 's' => $status]);
    }

    /**
     * @return string|null the id the next page starts below, null for the first page
     */
    public static function documentBefore(?string $cursor, ?int $status): ?string
    {
        if (null === $cursor) {
            return null;
        }
        $data = self::decode($cursor);
        $statusMatches = \array_key_exists('s', $data) && $data['s'] === $status;

        return $statusMatches ? self::uuid($data) : throw self::invalid();
    }

    public static function forVendor(string $nameKey, string $lastId): string
    {
        return self::encode(['v' => self::VERSION, 'k' => $nameKey, 'id' => $lastId]);
    }

    /**
     * @return array{nameKey: string, id: string}|null
     */
    public static function vendorAfter(?string $cursor): ?array
    {
        if (null === $cursor) {
            return null;
        }
        $data = self::decode($cursor);
        $nameKey = $data['k'] ?? null;

        return \is_string($nameKey) ? ['nameKey' => $nameKey, 'id' => self::uuid($data)] : throw self::invalid();
    }

    /**
     * @param array<string, int|string|null> $data
     */
    private static function encode(array $data): string
    {
        return rtrim(strtr(base64_encode(json_encode($data, \JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
    }

    /**
     * @return array<array-key, mixed>
     */
    private static function decode(string $cursor): array
    {
        $json = base64_decode(strtr($cursor, '-_', '+/'), true);
        try {
            $data = false === $json ? null : json_decode($json, true, 4, \JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw self::invalid();
        }
        if (!\is_array($data) || self::VERSION !== ($data['v'] ?? null)) {
            throw self::invalid();
        }

        return $data;
    }

    /**
     * @param array<array-key, mixed> $data
     */
    private static function uuid(array $data): string
    {
        $id = $data['id'] ?? null;

        return \is_string($id) && UuidFormat::isValid($id) ? $id : throw self::invalid();
    }

    private static function invalid(): ApiProblem
    {
        return ApiProblem::invalid('cursor', 'The cursor is not valid for this list.');
    }
}
