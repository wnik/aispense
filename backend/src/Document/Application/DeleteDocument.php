<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Document\DocumentNotFound;
use App\Document\Domain\Document\DocumentRepository;
use App\Document\Domain\File\FileStorage;
use Psr\Log\LoggerInterface;
use RuntimeException;

/**
 * Deletes an owned document with its lines and its file. The row goes first: a file left behind
 * by a failed delete is logged and removed later by the orphan sweep, never the other way round.
 */
final readonly class DeleteDocument
{
    public function __construct(
        private DocumentRepository $documents,
        private FileStorage $storage,
        private LoggerInterface $logger,
    ) {
    }

    public function delete(int $ownerId, string $documentId): void
    {
        $document = $this->documents->findOwned($documentId, $ownerId) ?? throw new DocumentNotFound();
        $storageKey = $document->file()->storageKey;
        $this->documents->remove($document);
        $context = ['documentId' => $documentId, 'ownerId' => $ownerId];
        try {
            $this->storage->delete($storageKey);
        } catch (RuntimeException) {
            $this->logger->error('document.file_delete_failed', $context);
        }
        $this->logger->info('document.deleted', $context);
    }
}
