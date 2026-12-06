<?php

declare(strict_types=1);

namespace App\Shared\Domain;

/**
 * The canonical text form of a UUID (lower case, 8-4-4-4-12 hex digits).
 */
final class UuidFormat
{
    public static function isValid(string $value): bool
    {
        return 1 === preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $value);
    }

    /**
     * The canonical form of a client-sent UUID, or a violation of the field.
     */
    public static function canonical(string $value, string $field): string
    {
        $canonical = strtolower($value);
        if (!self::isValid($canonical)) {
            throw ValidationFailed::forField($field, 'Must be a UUID.');
        }

        return $canonical;
    }
}
