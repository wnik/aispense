<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\File\IncomingFile;
use App\Document\Domain\File\StoredFile;
use App\Document\Domain\Money\Currency;
use App\Shared\Domain\ValidationFailed;
use DateTimeImmutable;

/**
 * An uploaded receipt, invoice or bill of one owner. It starts as a draft (details missing) and
 * becomes an expense once its details are complete. The status is kept as its stored number so
 * that statuses added by later features load without a code change here.
 */
final class Document
{
    private int $status;

    private ExpenseDetails $details;

    private DocumentExtras $extras;

    private DateTimeImmutable $updatedAt;

    private function __construct(
        private readonly string $id,
        private readonly int $ownerId,
        private DocumentKind $kind,
        private readonly string $idempotencyKey,
        private readonly StoredFile $file,
        private readonly DateTimeImmutable $createdAt,
    ) {
        $this->status = DocumentStatus::DetailsMissing->value;
        $this->details = new ExpenseDetails();
        $this->extras = new DocumentExtras();
        $this->updatedAt = $createdAt;
    }

    public static function upload(DocumentUpload $upload, StoredFile $file, DateTimeImmutable $now): self
    {
        return new self($upload->documentId, $upload->ownerId, $upload->kind, $upload->idempotencyKey, $file, $now);
    }

    /**
     * True when a retried upload with this key carries the very file this document stores.
     */
    public function replays(string $idempotencyKey, IncomingFile $incoming): bool
    {
        return $this->idempotencyKey === $idempotencyKey && $this->file->sameContentAs($incoming);
    }

    public function changeKind(DocumentKind $kind, DateTimeImmutable $now): void
    {
        if ($this->kind === $kind) {
            return;
        }
        $this->kind = $kind;
        $this->touch($now);
    }

    /**
     * Sets all five details at once and makes the document complete, so a complete document
     * always has every required detail; partial details are rejected.
     */
    public function completeDetails(ExpenseDetails $details, DateTimeImmutable $now): void
    {
        if (!$details->isComplete()) {
            throw ValidationFailed::forField('details', 'Amount, currency, date, vendor and category are all required.');
        }
        $this->details = $details;
        if (DocumentStatus::Complete->value !== $this->status) {
            $this->status = DocumentStatus::Complete->value;
        }
        $this->touch($now);
    }

    public function reviseExtras(DocumentExtras $extras, DateTimeImmutable $now): void
    {
        $this->extras = $extras;
        $this->touch($now);
    }

    /**
     * The currency line amounts are read in; lines need the document's currency first.
     */
    public function currencyForLines(): Currency
    {
        if (null === $this->details->currency) {
            throw new DocumentCurrencyMissing();
        }

        return Currency::fromCode($this->details->currency);
    }

    /**
     * Records a change; the time never moves backwards, even if replicas' clocks disagree.
     */
    public function touch(DateTimeImmutable $now): void
    {
        $this->updatedAt = max($this->updatedAt, $now);
    }

    public function documentId(): string
    {
        return $this->id;
    }

    public function ownerId(): int
    {
        return $this->ownerId;
    }

    public function file(): StoredFile
    {
        return $this->file;
    }

    public function extras(): DocumentExtras
    {
        return $this->extras;
    }
}
