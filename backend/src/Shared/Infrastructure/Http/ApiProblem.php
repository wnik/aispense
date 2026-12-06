<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use App\Shared\Domain\Violation;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * An HTTP-level refusal with a reason, raised by adapters (rate limits, body limits, origin checks).
 */
final class ApiProblem extends HttpException
{
    /**
     * @param list<Violation>       $violations
     * @param array<string, string> $headers
     */
    public function __construct(
        int $status,
        public readonly string $reason,
        string $message,
        public readonly array $violations = [],
        array $headers = [],
    ) {
        parent::__construct($status, $message, null, $headers);
    }

    public static function invalid(string $field, string $message): self
    {
        return new self(422, 'validation_failed', 'The request is invalid.', [new Violation($field, $message)]);
    }
}
