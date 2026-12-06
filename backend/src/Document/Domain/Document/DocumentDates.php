<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Shared\Domain\ValidationFailed;
use DateTimeImmutable;

/**
 * The dates a document carries beyond the expense date: issue and sale (invoice), payment due
 * (invoice, bill) and the billing period (bill). All optional.
 */
final readonly class DocumentDates
{
    public function __construct(
        public ?DateTimeImmutable $issueDate = null,
        public ?DateTimeImmutable $saleDate = null,
        public ?DateTimeImmutable $dueDate = null,
        public ?DateTimeImmutable $periodFrom = null,
        public ?DateTimeImmutable $periodTo = null,
    ) {
        if (null !== $periodFrom && null !== $periodTo && $periodTo < $periodFrom) {
            throw ValidationFailed::forField('billingPeriod.to', 'The end of the period cannot be before its start.');
        }
        if (null !== $issueDate && null !== $dueDate && $dueDate < $issueDate) {
            throw ValidationFailed::forField('dueDate', 'The due date cannot be before the issue date.');
        }
    }
}
