<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Domain\Lines\DocumentLines;
use App\Document\Domain\Lines\ItemInput;
use App\Document\Domain\Lines\ItemPriceInput;
use App\Document\Domain\Lines\VatLineInput;
use App\Shared\Domain\ViolationCollector;
use App\Shared\Infrastructure\Http\JsonObject;

/**
 * Maps the body of PUT /documents/{id}/lines to the line inputs of the domain. Only the JSON
 * shape is checked here; the domain validates the values.
 */
final readonly class DocumentLinesInput
{
    /**
     * @param list<ItemInput>    $items
     * @param list<VatLineInput> $vatLines
     */
    private function __construct(
        public array $items,
        public array $vatLines,
    ) {
    }

    public static function fromJson(JsonObject $body): self
    {
        $collector = new ViolationCollector();
        $items = [];
        foreach ($body->objects('items', DocumentLines::MAX_ITEMS) as $item) {
            $items[] = $collector->attempt(static fn (): ItemInput => self::item($item));
        }
        $vatLines = [];
        foreach ($body->objects('vatLines', DocumentLines::MAX_VAT_LINES) as $line) {
            $vatLines[] = $collector->attempt(static fn (): VatLineInput => new VatLineInput($line->string('rate'), $line->string('net'), $line->string('vat'), $line->string('gross')));
        }
        if ($collector->hasViolations()) {
            throw $collector->failure();
        }

        return new self(array_values(array_filter($items)), array_values(array_filter($vatLines)));
    }

    private static function item(JsonObject $item): ItemInput
    {
        return new ItemInput(
            $item->string('description'),
            $item->string('quantity'),
            $item->optionalString('unit'),
            new ItemPriceInput($item->string('unitPrice'), $item->optionalString('discount'), $item->string('lineTotal'), $item->optionalString('vatRate')),
            $item->optionalString('categoryId'),
        );
    }
}
