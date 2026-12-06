<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

/**
 * Port: the line items and VAT breakdown of documents, always replaced as a whole.
 */
interface DocumentLinesRepository
{
    public function replace(string $documentId, DocumentLines $lines): void;
}
