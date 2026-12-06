<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use JsonException;
use Symfony\Component\HttpFoundation\Request;

/**
 * Reads a JSON object request body within bounded size and depth.
 */
final class JsonBody
{
    public const int MAX_BYTES = 262_144;
    private const int MAX_DEPTH = 16;

    public static function decode(Request $request): JsonObject
    {
        $content = $request->getContent();
        if (\strlen($content) > self::MAX_BYTES) {
            throw new ApiProblem(413, 'payload_too_large', 'The request body is too large.');
        }

        try {
            $data = json_decode($content, true, self::MAX_DEPTH, \JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw ApiProblem::invalid('body', 'Send a JSON object.');
        }
        if (!\is_array($data) || (array_is_list($data) && [] !== $data)) {
            throw ApiProblem::invalid('body', 'Send a JSON object.');
        }

        /** @var array<string, mixed> $data */
        return new JsonObject($data, '');
    }
}
