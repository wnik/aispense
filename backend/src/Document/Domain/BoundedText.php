<?php

declare(strict_types=1);

namespace App\Document\Domain;

use App\Shared\Domain\ValidationFailed;

/**
 * The one rule for free text: trimmed, inner whitespace collapsed, no control characters,
 * at most a given number of characters. Empty optional text is "absent".
 */
final class BoundedText
{
    public static function optional(?string $value, int $maxLength, string $field): ?string
    {
        if (null === $value) {
            return null;
        }
        $text = self::normalise($value, $field);
        if ('' === $text) {
            return null;
        }
        if (mb_strlen($text) > $maxLength) {
            throw ValidationFailed::forField($field, \sprintf('Use at most %d characters.', $maxLength));
        }

        return $text;
    }

    public static function required(string $value, int $maxLength, string $field): string
    {
        return self::optional($value, $maxLength, $field) ?? throw ValidationFailed::forField($field, 'This field is required.');
    }

    private static function normalise(string $value, string $field): string
    {
        if (!mb_check_encoding($value, 'UTF-8') || 1 === preg_match('/[\p{Cc}\p{Cf}]/u', $value)) {
            throw ValidationFailed::forField($field, 'Remove control characters.');
        }

        return trim((string) preg_replace('/\s+/u', ' ', $value));
    }
}
