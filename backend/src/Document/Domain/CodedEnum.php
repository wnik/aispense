<?php

declare(strict_types=1);

namespace App\Document\Domain;

use App\Shared\Domain\ValidationFailed;

/**
 * An enum stored as a number and exchanged as a stable text code (for example "receipt").
 */
trait CodedEnum
{
    abstract public function code(): string;

    public static function fromCode(string $code, string $field): self
    {
        foreach (self::cases() as $case) {
            if ($case->code() === $code) {
                return $case;
            }
        }

        throw ValidationFailed::forField($field, 'Use one of: '.implode(', ', self::codes()).'.');
    }

    public static function optionalFromCode(?string $code, string $field): ?self
    {
        return null === $code ? null : self::fromCode($code, $field);
    }

    /**
     * @return list<string>
     */
    public static function codes(): array
    {
        return array_map(static fn (self $case): string => $case->code(), self::cases());
    }
}
