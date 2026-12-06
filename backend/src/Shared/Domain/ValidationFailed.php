<?php

declare(strict_types=1);

namespace App\Shared\Domain;

/**
 * The input breaks one or more rules; each broken rule is a violation of one field.
 */
final class ValidationFailed extends DomainRejection
{
    /**
     * @param list<Violation> $violations
     */
    public function __construct(array $violations)
    {
        parent::__construct(RejectionKind::Invalid, 'validation_failed', 'The request is invalid.', $violations);
    }

    public static function forField(string $field, string $message): self
    {
        return new self([new Violation($field, $message)]);
    }
}
