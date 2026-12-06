<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Document\Document;

/**
 * The stored document and whether the request replayed an earlier upload with the same key.
 */
final readonly class UploadOutcome
{
    public function __construct(
        public Document $document,
        public bool $replayed,
    ) {
    }
}
