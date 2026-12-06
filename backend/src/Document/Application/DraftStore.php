<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Document\Document;
use App\Document\Domain\Document\DocumentRepository;
use App\Document\Domain\Document\DocumentUpload;
use App\Document\Domain\File\FileStorage;
use App\Document\Domain\File\IncomingFile;
use App\Document\Domain\File\StoredFile;
use App\Shared\Domain\DomainRejection;
use DateTimeImmutable;
use Psr\Log\LoggerInterface;
use Throwable;

/**
 * Writes the file of a new draft first and its row after; a row that cannot be written takes
 * its file with it, so no file is left without a document.
 */
final readonly class DraftStore
{
    public function __construct(
        private DocumentRepository $documents,
        private FileStorage $storage,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * Null when a concurrent request with the same idempotency key stored its document first.
     */
    public function store(DocumentUpload $upload, FileContent $content, IncomingFile $incoming, DateTimeImmutable $now): ?Document
    {
        $file = $this->accept($upload, $now, $incoming);
        $stream = $content->stream();
        try {
            $this->storage->put($file->storageKey, $stream);
        } finally {
            fclose($stream);
        }
        $document = Document::upload($upload, $file, $now);
        try {
            $added = $this->documents->add($document);
        } catch (Throwable $failure) {
            $this->storage->delete($file->storageKey);

            throw $failure;
        }
        if (!$added) {
            $this->storage->delete($file->storageKey);

            return null;
        }

        return $document;
    }

    private function accept(DocumentUpload $upload, DateTimeImmutable $now, IncomingFile $incoming): StoredFile
    {
        try {
            return StoredFile::accept($upload->documentId, $now, $incoming);
        } catch (DomainRejection $rejection) {
            $this->logger->info('document.upload_rejected', ['ownerId' => $upload->ownerId, 'reason' => $rejection->reason]);

            throw $rejection;
        }
    }
}
