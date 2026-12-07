<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use Psr\Log\AbstractLogger;
use Stringable;

/**
 * The application logger in the test environment (config/services.yaml, when@test): keeps the
 * records so tests can check what is logged, and what is not (PII, secrets).
 */
final class RecordingLogger extends AbstractLogger
{
    /** @var list<array{level: string, message: string, context: array<mixed>}> */
    private array $records = [];

    /**
     * @param array<mixed> $context
     */
    public function log(mixed $level, string|Stringable $message, array $context = []): void
    {
        $this->records[] = ['level' => \is_string($level) ? $level : 'unknown', 'message' => (string) $message, 'context' => $context];
    }

    /**
     * @return list<array{level: string, message: string, context: array<mixed>}>
     */
    public function records(string $level): array
    {
        return array_values(array_filter($this->records, static fn (array $record): bool => $level === $record['level']));
    }

    /**
     * @return list<array{level: string, message: string, context: array<mixed>}>
     */
    public function all(): array
    {
        return $this->records;
    }
}
