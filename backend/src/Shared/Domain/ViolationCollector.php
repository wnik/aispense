<?php

declare(strict_types=1);

namespace App\Shared\Domain;

/**
 * Runs several independent validations and gathers their violations, so a request learns about
 * every invalid field at once.
 */
final class ViolationCollector
{
    /** @var list<Violation> */
    private array $violations = [];

    /**
     * @template T
     *
     * @param callable(): T $validation
     *
     * @return T|null null when the validation failed
     */
    public function attempt(callable $validation): mixed
    {
        try {
            return $validation();
        } catch (ValidationFailed $failure) {
            $this->violations = [...$this->violations, ...$failure->violations];

            return null;
        }
    }

    public function add(Violation $violation): void
    {
        $this->violations[] = $violation;
    }

    public function hasViolations(): bool
    {
        return [] !== $this->violations;
    }

    public function failure(): ValidationFailed
    {
        return new ValidationFailed($this->violations);
    }
}
