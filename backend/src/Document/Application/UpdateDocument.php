<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Document\Document;
use App\Document\Domain\Document\DocumentExtras;
use Closure;
use DateTimeImmutable;
use Psr\Log\LoggerInterface;

/**
 * Changes the kind and the optional data of an owned document; the status, file and owner never
 * change here.
 */
final readonly class UpdateDocument
{
    public function __construct(
        private OwnedDocuments $documents,
        private LoggerInterface $logger,
    ) {
    }

    public function update(int $ownerId, string $documentId, DocumentRevision $revision): Document
    {
        $document = $this->documents->change($ownerId, $documentId, static function (Document $document, DateTimeImmutable $now) use ($revision): void {
            if ([] !== $revision->extrasChanges) {
                $document->reviseExtras(array_reduce(
                    $revision->extrasChanges,
                    static fn (DocumentExtras $extras, Closure $change): DocumentExtras => $change($extras),
                    $document->extras(),
                ), $now);
            }
            if (null !== $revision->kind) {
                $document->changeKind($revision->kind, $now);
            }
        });
        $this->logger->info('document.updated', ['documentId' => $document->documentId(), 'ownerId' => $ownerId]);

        return $document;
    }
}
