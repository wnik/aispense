<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Clock;
use App\Document\Domain\Document\Document;
use App\Document\Domain\Document\DocumentKind;
use App\Document\Domain\Document\DocumentRepository;
use App\Document\Domain\Document\DocumentUpload;
use App\Document\Domain\Document\IdempotencyKeyConflict;
use App\Document\Domain\File\IncomingFile;
use App\Document\Domain\IdGenerator;
use App\Shared\Domain\UuidFormat;
use Psr\Log\LoggerInterface;

/**
 * Stores an uploaded file as a new draft document. The unique (owner, idempotency key) decides
 * retries and races: the same key with the same file replays the stored document, the same key
 * with another file is a conflict.
 */
final readonly class UploadDocument
{
    public function __construct(
        private DocumentRepository $documents,
        private DraftStore $drafts,
        private IdGenerator $ids,
        private Clock $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function upload(int $ownerId, DocumentKind $kind, string $idempotencyKey, FileContent $content): UploadOutcome
    {
        $key = UuidFormat::canonical($idempotencyKey, 'Idempotency-Key');
        $incoming = $content->describe();
        $existing = $this->documents->findByIdempotencyKey($ownerId, $key);
        if (null !== $existing) {
            return $this->replay($existing, $key, $incoming);
        }

        $upload = new DocumentUpload($this->ids->next(), $ownerId, $kind, $key);
        $document = $this->drafts->store($upload, $content, $incoming, $this->clock->now());
        if (null === $document) {
            $winner = $this->documents->findByIdempotencyKey($ownerId, $key) ?? throw new IdempotencyKeyConflict();

            return $this->replay($winner, $key, $incoming);
        }
        $this->logger->info('document.uploaded', [
            'documentId' => $upload->documentId,
            'ownerId' => $ownerId,
            'sizeBytes' => $document->file()->sizeBytes,
            'mediaType' => $document->file()->mediaType->extension(),
        ]);

        return new UploadOutcome($document, false);
    }

    private function replay(Document $existing, string $key, IncomingFile $incoming): UploadOutcome
    {
        $context = ['documentId' => $existing->documentId(), 'ownerId' => $existing->ownerId()];
        if (!$existing->replays($key, $incoming)) {
            $this->logger->info('document.upload_conflict', $context);

            throw new IdempotencyKeyConflict();
        }
        $this->logger->info('document.upload_replayed', $context);

        return new UploadOutcome($existing, true);
    }
}
