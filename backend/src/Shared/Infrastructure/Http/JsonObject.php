<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use App\Shared\Domain\ValidationFailed;

/**
 * A decoded JSON object with typed accessors. A value of the wrong type is a violation of its
 * field, named by its JSON path (for example "items[3].quantity").
 */
final readonly class JsonObject
{
    /**
     * @param array<array-key, mixed> $data
     */
    public function __construct(
        private array $data,
        private string $path,
    ) {
    }

    public function has(string $field): bool
    {
        return \array_key_exists($field, $this->data);
    }

    public function path(string $field): string
    {
        return '' === $this->path ? $field : $this->path.'.'.$field;
    }

    public function string(string $field): string
    {
        return $this->optionalString($field) ?? throw ValidationFailed::forField($this->path($field), 'This field is required.');
    }

    public function optionalString(string $field): ?string
    {
        $value = $this->data[$field] ?? null;
        if (null === $value || \is_string($value)) {
            return $value;
        }

        throw ValidationFailed::forField($this->path($field), 'Must be a string.');
    }

    public function object(string $field): ?self
    {
        $value = $this->data[$field] ?? null;
        if (null === $value) {
            return null;
        }
        if (!\is_array($value) || (array_is_list($value) && [] !== $value)) {
            throw ValidationFailed::forField($this->path($field), 'Must be an object.');
        }

        return new self($value, $this->path($field));
    }

    /**
     * @return list<self>
     */
    public function objects(string $field, int $max): array
    {
        $value = $this->data[$field] ?? [];
        if (!\is_array($value) || !array_is_list($value)) {
            throw ValidationFailed::forField($this->path($field), 'Must be an array.');
        }
        if (\count($value) > $max) {
            throw ValidationFailed::forField($this->path($field), \sprintf('At most %d entries are allowed.', $max));
        }

        $objects = [];
        foreach ($value as $index => $entry) {
            $entryPath = \sprintf('%s[%d]', $this->path($field), $index);
            if (!\is_array($entry) || (array_is_list($entry) && [] !== $entry)) {
                throw ValidationFailed::forField($entryPath, 'Must be an object.');
            }
            $objects[] = new self($entry, $entryPath);
        }

        return $objects;
    }
}
