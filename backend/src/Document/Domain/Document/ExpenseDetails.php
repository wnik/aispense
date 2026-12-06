<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\Money\Money;
use App\Shared\Domain\ValidationFailed;
use DateTimeImmutable;

/**
 * The details that make a document an expense. Every field may be empty on a draft, so a later
 * process (document-ocr) can fill them one by one.
 */
final readonly class ExpenseDetails
{
    public function __construct(
        public ?int $amountMinor = null,
        public ?string $currency = null,
        public ?DateTimeImmutable $expenseDate = null,
        public ?string $vendorId = null,
        public ?string $categoryId = null,
    ) {
    }

    /**
     * Complete details; the expense date may not be after today in the business time zone.
     */
    public static function complete(Money $amount, DateTimeImmutable $expenseDate, string $vendorId, string $categoryId, DateTimeImmutable $today): self
    {
        return new self($amount->minor, $amount->currency->code, self::pastExpenseDate($expenseDate, $today), $vendorId, $categoryId);
    }

    /**
     * The expense date, refused when it is after today in the business time zone.
     */
    public static function pastExpenseDate(DateTimeImmutable $expenseDate, DateTimeImmutable $today): DateTimeImmutable
    {
        if ($expenseDate->format('Y-m-d') > $today->format('Y-m-d')) {
            throw ValidationFailed::forField('expenseDate', 'The date cannot be in the future.');
        }

        return $expenseDate;
    }

    public function isComplete(): bool
    {
        return null !== $this->amountMinor && null !== $this->currency && null !== $this->expenseDate
            && null !== $this->vendorId && null !== $this->categoryId;
    }
}
