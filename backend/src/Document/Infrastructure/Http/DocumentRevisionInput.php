<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\DocumentRevision;
use App\Document\Domain\BoundedText;
use App\Document\Domain\CalendarDate;
use App\Document\Domain\Document\Buyer;
use App\Document\Domain\Document\DocumentDates;
use App\Document\Domain\Document\DocumentExtras;
use App\Document\Domain\Document\DocumentKind;
use App\Document\Domain\Document\PaymentMethod;
use App\Shared\Domain\ViolationCollector;
use App\Shared\Infrastructure\Http\JsonObject;
use Closure;
use DateTimeImmutable;

/**
 * Maps a JSON merge-patch of a document to a DocumentRevision: an absent field stays as it is,
 * null clears it, and a nested object (billingPeriod, placeOfPurchase, buyer) replaces the whole
 * group. Every field is validated before anything changes, and all violations are reported.
 */
final class DocumentRevisionInput
{
    public static function fromJson(JsonObject $body): DocumentRevision
    {
        $collector = new ViolationCollector();
        $kind = $body->has('kind') ? $collector->attempt(static fn (): DocumentKind => DocumentKind::fromCode($body->string('kind'), 'kind')) : null;
        $changes = [
            $collector->attempt(static fn (): ?Closure => self::documentNumber($body)),
            $collector->attempt(static fn (): ?Closure => self::dates($body)),
            $collector->attempt(static fn (): ?Closure => self::paymentMethod($body)),
            $collector->attempt(static fn (): ?Closure => self::placeOfPurchase($body)),
            $collector->attempt(static fn (): ?Closure => self::buyer($body)),
        ];
        if ($collector->hasViolations()) {
            throw $collector->failure();
        }

        return new DocumentRevision($kind, array_values(array_filter($changes)));
    }

    /**
     * @return (Closure(DocumentExtras): DocumentExtras)|null
     */
    private static function documentNumber(JsonObject $body): ?Closure
    {
        if (!$body->has('documentNumber')) {
            return null;
        }
        $number = BoundedText::optional($body->optionalString('documentNumber'), 64, 'documentNumber');

        return static fn (DocumentExtras $extras): DocumentExtras => $extras->withDocumentNumber($number);
    }

    /**
     * @return (Closure(DocumentExtras): DocumentExtras)|null
     */
    private static function dates(JsonObject $body): ?Closure
    {
        $sent = [];
        foreach (['issueDate', 'saleDate', 'dueDate'] as $field) {
            if ($body->has($field)) {
                $sent[$field] = CalendarDate::optional($body->optionalString($field), $field);
            }
        }
        if ($body->has('billingPeriod')) {
            $period = $body->object('billingPeriod');
            $sent['periodFrom'] = CalendarDate::optional($period?->optionalString('from'), 'billingPeriod.from');
            $sent['periodTo'] = CalendarDate::optional($period?->optionalString('to'), 'billingPeriod.to');
        }
        if ([] === $sent) {
            return null;
        }
        // Checks the order of the sent dates now, so the violation is reported with the others.
        new DocumentDates($sent['issueDate'] ?? null, null, $sent['dueDate'] ?? null, $sent['periodFrom'] ?? null, $sent['periodTo'] ?? null);

        return static function (DocumentExtras $extras) use ($sent): DocumentExtras {
            $current = $extras->dates;
            $pick = static fn (string $field, ?DateTimeImmutable $now): ?DateTimeImmutable => \array_key_exists($field, $sent) ? $sent[$field] : $now;

            return $extras->withDates(new DocumentDates(
                $pick('issueDate', $current->issueDate),
                $pick('saleDate', $current->saleDate),
                $pick('dueDate', $current->dueDate),
                $pick('periodFrom', $current->periodFrom),
                $pick('periodTo', $current->periodTo),
            ));
        };
    }

    /**
     * @return (Closure(DocumentExtras): DocumentExtras)|null
     */
    private static function paymentMethod(JsonObject $body): ?Closure
    {
        if (!$body->has('paymentMethod')) {
            return null;
        }
        $method = PaymentMethod::optionalFromCode($body->optionalString('paymentMethod'), 'paymentMethod');

        return static fn (DocumentExtras $extras): DocumentExtras => $extras->withPaymentMethod($method);
    }

    /**
     * @return (Closure(DocumentExtras): DocumentExtras)|null
     */
    private static function placeOfPurchase(JsonObject $body): ?Closure
    {
        if (!$body->has('placeOfPurchase')) {
            return null;
        }
        $place = AddressInput::fromJson($body->object('placeOfPurchase'), 'placeOfPurchase');

        return static fn (DocumentExtras $extras): DocumentExtras => $extras->withPlaceOfPurchase($place);
    }

    /**
     * @return (Closure(DocumentExtras): DocumentExtras)|null
     */
    private static function buyer(JsonObject $body): ?Closure
    {
        if (!$body->has('buyer')) {
            return null;
        }
        $json = $body->object('buyer');
        $buyer = null === $json
            ? new Buyer()
            : Buyer::fromInput($json->optionalString('name'), $json->optionalString('taxId'), AddressInput::fromJson($json->object('address'), 'buyer.address'));

        return static fn (DocumentExtras $extras): DocumentExtras => $extras->withBuyer($buyer);
    }
}
