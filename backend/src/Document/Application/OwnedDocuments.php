<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Clock;
use App\Document\Domain\Document\Document;
use App\Document\Domain\Document\DocumentNotFound;
use App\Document\Domain\Document\DocumentRepository;
use DateTimeImmutable;

/**
 * The one way a use case changes an existing document: in a transaction, with the owner's
 * document locked against concurrent changes, saved after the change. Another owner's document
 * is not found.
 */
final readonly class OwnedDocuments
{
    public function __construct(
        private DocumentRepository $documents,
        private TransactionRunner $transactions,
        private Clock $clock,
    ) {
    }

    /**
     * @param callable(Document, DateTimeImmutable): void $change
     */
    public function change(int $ownerId, string $documentId, callable $change): Document
    {
        return $this->transactions->run(function () use ($ownerId, $documentId, $change): Document {
            $document = $this->documents->lockOwned($documentId, $ownerId) ?? throw new DocumentNotFound();
            $change($document, $this->clock->now());
            $this->documents->save($document);

            return $document;
        });
    }
}
