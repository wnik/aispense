<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\CalendarDate;
use App\Document\Domain\Document\ExpenseDetails;
use App\Document\Domain\Money\Currency;
use App\Document\Domain\Money\Money;
use App\Shared\Domain\UuidFormat;
use App\Shared\Domain\ValidationFailed;
use App\Shared\Domain\ViolationCollector;
use DateTimeImmutable;

/**
 * The expense details as the client sent them, not yet validated. An absent currency means PLN.
 */
final readonly class DetailsInput
{
    public function __construct(
        public ?string $amount,
        public ?string $currency,
        public ?string $expenseDate,
        public ?string $vendorId,
        public ?string $categoryId,
    ) {
    }

    /**
     * Validates every field at once and reports all violations together.
     */
    public function toDetails(DateTimeImmutable $today): ExpenseDetails
    {
        $collector = new ViolationCollector();
        $currency = $collector->attempt(fn (): Currency => Currency::fromCode($this->currency ?? Currency::DEFAULT));
        $amount = null === $currency ? null : $collector->attempt(fn (): Money => Money::positive(self::required($this->amount, 'amount'), $currency, 'amount'));
        $date = $collector->attempt(fn (): DateTimeImmutable => ExpenseDetails::pastExpenseDate(CalendarDate::required(self::required($this->expenseDate, 'expenseDate'), 'expenseDate'), $today));
        $vendorId = $collector->attempt(fn (): string => UuidFormat::canonical(self::required($this->vendorId, 'vendorId'), 'vendorId'));
        $categoryId = $collector->attempt(fn (): string => UuidFormat::canonical(self::required($this->categoryId, 'categoryId'), 'categoryId'));
        if (null === $amount || null === $date || null === $vendorId || null === $categoryId) {
            throw $collector->failure();
        }

        return ExpenseDetails::complete($amount, $date, $vendorId, $categoryId, $today);
    }

    private static function required(?string $value, string $field): string
    {
        if (null === $value || '' === trim($value)) {
            throw ValidationFailed::forField($field, 'This field is required.');
        }

        return $value;
    }
}
