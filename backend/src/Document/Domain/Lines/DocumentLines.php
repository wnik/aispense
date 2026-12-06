<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Document\Domain\IdGenerator;
use App\Document\Domain\Money\Currency;
use App\Shared\Domain\ValidationFailed;
use App\Shared\Domain\Violation;
use App\Shared\Domain\ViolationCollector;

/**
 * The line items and the VAT breakdown of one document, replaced as a whole. At most 200 items
 * and 10 VAT lines, one VAT line per rate.
 */
final readonly class DocumentLines
{
    public const int MAX_ITEMS = 200;
    public const int MAX_VAT_LINES = 10;

    /**
     * @param list<DocumentItem> $items
     * @param list<VatLine>      $vatLines
     */
    private function __construct(
        public array $items,
        public array $vatLines,
    ) {
    }

    /**
     * Validates every line and reports all violations at once.
     *
     * @param list<ItemInput>    $items
     * @param list<VatLineInput> $vatLines
     */
    public static function parse(array $items, array $vatLines, Currency $currency, IdGenerator $ids): self
    {
        if (\count($items) > self::MAX_ITEMS) {
            throw ValidationFailed::forField('items', \sprintf('Use at most %d items.', self::MAX_ITEMS));
        }
        if (\count($vatLines) > self::MAX_VAT_LINES) {
            throw ValidationFailed::forField('vatLines', \sprintf('Use at most %d VAT lines.', self::MAX_VAT_LINES));
        }
        $collector = new ViolationCollector();
        $parsedItems = [];
        foreach ($items as $index => $item) {
            $parsedItems[] = $collector->attempt(static fn (): DocumentItem => DocumentItem::parse($ids->next(), $index + 1, $item, $currency, 'items['.$index.']'));
        }
        $parsedVatLines = [];
        foreach ($vatLines as $index => $vatLine) {
            $parsedVatLines[] = $collector->attempt(static fn (): VatLine => VatLine::parse($ids->next(), $index + 1, $vatLine, $currency, 'vatLines['.$index.']'));
        }
        foreach (self::duplicateRates($parsedVatLines) as $violation) {
            $collector->add($violation);
        }
        if ($collector->hasViolations()) {
            throw $collector->failure();
        }

        return new self(array_values(array_filter($parsedItems)), array_values(array_filter($parsedVatLines)));
    }

    /**
     * The distinct category ids the items reference.
     *
     * @return list<string>
     */
    public function categoryIds(): array
    {
        $ids = array_map(static fn (DocumentItem $item): ?string => $item->categoryId, $this->items);

        return array_values(array_unique(array_filter($ids, static fn (?string $id): bool => null !== $id)));
    }

    /**
     * @param list<VatLine|null> $vatLines null where the line itself was invalid
     *
     * @return list<Violation>
     */
    private static function duplicateRates(array $vatLines): array
    {
        $seen = [];
        $violations = [];
        foreach ($vatLines as $index => $vatLine) {
            if (null === $vatLine) {
                continue;
            }
            if (isset($seen[$vatLine->rate->value])) {
                $violations[] = new Violation('vatLines['.$index.'].rate', 'Each rate may appear only once.');
            }
            $seen[$vatLine->rate->value] = true;
        }

        return $violations;
    }
}
