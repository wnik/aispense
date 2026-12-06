<?php

declare(strict_types=1);

namespace App\Shared\Domain;

/**
 * One broken input rule: the field (a JSON path such as "items[3].quantity") and a safe message.
 */
final readonly class Violation
{
    public function __construct(
        public string $field,
        public string $message,
    ) {
    }
}
