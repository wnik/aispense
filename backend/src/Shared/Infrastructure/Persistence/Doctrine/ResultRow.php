<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Persistence\Doctrine;

use DateTimeImmutable;
use DateTimeZone;
use Symfony\Component\Uid\Uuid;
use UnexpectedValueException;

/**
 * One row of a DBAL result read with typed accessors, so untyped database values never leave
 * the adapter. A missing column or a value of the wrong type is a programming error.
 */
final readonly class ResultRow
{
    /**
     * @param array<string, mixed> $values
     */
    public function __construct(private array $values)
    {
    }

    public function string(string $column): string
    {
        return $this->nullableString($column) ?? throw $this->unexpected($column);
    }

    public function nullableString(string $column): ?string
    {
        $value = $this->value($column);
        if (null === $value || \is_string($value)) {
            return $value;
        }

        return \is_int($value) ? (string) $value : throw $this->unexpected($column);
    }

    public function int(string $column): int
    {
        return $this->nullableInt($column) ?? throw $this->unexpected($column);
    }

    public function nullableInt(string $column): ?int
    {
        $value = $this->value($column);
        if (null === $value || \is_int($value)) {
            return $value;
        }

        return \is_string($value) && is_numeric($value) ? (int) $value : throw $this->unexpected($column);
    }

    public function bool(string $column): bool
    {
        return 0 !== $this->int($column);
    }

    /**
     * The canonical text of a BINARY(16) UUID column.
     */
    public function uuid(string $column): string
    {
        return $this->nullableUuid($column) ?? throw $this->unexpected($column);
    }

    public function nullableUuid(string $column): ?string
    {
        $value = $this->nullableString($column);

        return null === $value ? null : Uuid::fromBinary($value)->toRfc4122();
    }

    /**
     * A DATETIME column written in UTC, as an ISO 8601 timestamp.
     */
    public function timestamp(string $column): string
    {
        return new DateTimeImmutable($this->string($column), new DateTimeZone('UTC'))->format(\DATE_ATOM);
    }

    private function value(string $column): mixed
    {
        if (!\array_key_exists($column, $this->values)) {
            throw $this->unexpected($column);
        }

        return $this->values[$column];
    }

    private function unexpected(string $column): UnexpectedValueException
    {
        return new UnexpectedValueException(\sprintf('The result column "%s" is missing or has an unexpected type.', $column));
    }
}
