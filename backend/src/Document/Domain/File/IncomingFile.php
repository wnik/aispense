<?php

declare(strict_types=1);

namespace App\Document\Domain\File;

/**
 * What the domain needs to know about an uploaded file before it is stored: its size, its
 * leading bytes (for the type), its SHA-256 (raw 32 bytes) and the name the client gave it.
 */
final readonly class IncomingFile
{
    public function __construct(
        public int $sizeBytes,
        public string $head,
        public string $sha256,
        public ?string $clientName,
    ) {
    }
}
