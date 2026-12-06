<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

/**
 * Who uploads which new document, of which kind, under which idempotency key.
 */
final readonly class DocumentUpload
{
    public function __construct(
        public string $documentId,
        public int $ownerId,
        public DocumentKind $kind,
        public string $idempotencyKey,
    ) {
    }
}
