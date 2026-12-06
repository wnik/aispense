<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use App\Shared\Domain\Violation;
use OpenApi\Attributes as OA;

/**
 * The body of every API error: {"code": <HTTP status>, "message": "..."}, plus a machine-readable
 * "reason" and the field "violations" where they apply. It never carries internals.
 */
#[OA\Schema(
    schema: 'ApiError',
    required: ['code', 'message'],
    properties: [
        new OA\Property(property: 'code', description: 'The HTTP status code.', type: 'integer'),
        new OA\Property(property: 'message', description: 'The status text, or the reason for a 401.', type: 'string'),
        new OA\Property(
            property: 'reason',
            description: 'Why the request was refused.',
            type: 'string',
            enum: ['validation_failed', 'file_too_large', 'unsupported_media_type', 'idempotency_key_conflict', 'document_currency_missing', 'rate_limited', 'payload_too_large', 'cross_origin_request', 'not_found'],
        ),
        new OA\Property(
            property: 'violations',
            description: 'One entry per broken input rule.',
            type: 'array',
            items: new OA\Items(
                required: ['field', 'message'],
                properties: [
                    new OA\Property(property: 'field', type: 'string'),
                    new OA\Property(property: 'message', type: 'string'),
                ],
                type: 'object',
                additionalProperties: false,
            ),
        ),
    ],
    type: 'object',
    additionalProperties: false,
)]
final readonly class ApiError
{
    /**
     * @param list<Violation> $violations
     */
    public function __construct(
        public int $code,
        public string $message,
        public ?string $reason = null,
        public array $violations = [],
    ) {
    }

    /**
     * @return array{code: int, message: string, reason?: string, violations?: list<array{field: string, message: string}>}
     */
    public function toArray(): array
    {
        $error = ['code' => $this->code, 'message' => $this->message];
        if (null !== $this->reason) {
            $error['reason'] = $this->reason;
        }
        if ([] !== $this->violations) {
            $error['violations'] = array_map(
                static fn (Violation $violation): array => ['field' => $violation->field, 'message' => $violation->message],
                $this->violations,
            );
        }

        return $error;
    }
}
