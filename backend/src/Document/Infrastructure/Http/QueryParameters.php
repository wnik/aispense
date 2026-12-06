<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Shared\Infrastructure\Http\ApiProblem;
use Symfony\Component\HttpFoundation\Request;

/**
 * Typed access to the query parameters of the list endpoints; a malformed value is a violation of
 * its parameter.
 */
final class QueryParameters
{
    public static function string(Request $request, string $name): ?string
    {
        $value = $request->query->all()[$name] ?? null;
        if (null === $value || \is_string($value)) {
            return $value;
        }

        throw ApiProblem::invalid($name, 'Must be a single value.');
    }

    /**
     * The bounded page size from "limit".
     */
    public static function limit(Request $request, int $default, int $max): int
    {
        $limit = self::string($request, 'limit');
        if (null === $limit) {
            return $default;
        }
        if (1 !== preg_match('/^[1-9]\d{0,2}$/D', $limit) || (int) $limit > $max) {
            throw ApiProblem::invalid('limit', \sprintf('Use a whole number from 1 to %d.', $max));
        }

        return (int) $limit;
    }
}
