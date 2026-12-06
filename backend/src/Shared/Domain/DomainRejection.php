<?php

declare(strict_types=1);

namespace App\Shared\Domain;

use DomainException;

/**
 * A rule of the domain refused the request. The message is safe to show to the client:
 * it never contains internals or personal data.
 */
abstract class DomainRejection extends DomainException
{
    /**
     * @param list<Violation> $violations
     */
    public function __construct(
        public readonly RejectionKind $kind,
        public readonly string $reason,
        string $message,
        public readonly array $violations = [],
    ) {
        parent::__construct($message);
    }
}
