<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use OpenApi\Attributes as OA;

/**
 * The body of every API error: {"code": <HTTP status>, "message": "..."}. It never carries internals.
 */
#[OA\Schema(
    schema: 'ApiError',
    required: ['code', 'message'],
    properties: [
        new OA\Property(property: 'code', description: 'The HTTP status code.', type: 'integer'),
        new OA\Property(property: 'message', description: 'The status text, or the reason for a 401.', type: 'string'),
    ],
    type: 'object',
    additionalProperties: false,
)]
final readonly class ApiError
{
    public function __construct(
        public int $code,
        public string $message,
    ) {
    }

    /**
     * @return array{code: int, message: string}
     */
    public function toArray(): array
    {
        return ['code' => $this->code, 'message' => $this->message];
    }
}
