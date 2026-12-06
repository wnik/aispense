<?php

declare(strict_types=1);

namespace App\Document\Domain\Lines;

use App\Document\Domain\BoundedText;
use App\Document\Domain\Money\Currency;
use App\Document\Domain\Money\Money;
use App\Shared\Domain\UuidFormat;
use App\Shared\Domain\ValidationFailed;

/**
 * One line of a document as printed: the line total is stored as printed and only bounded by
 * quantity × unit price, because shops round and discount per line in different ways.
 */
final readonly class DocumentItem
{
    public string $description;

    public int $quantityMilli;

    public ?UnitOfMeasure $unit;

    public LineAmounts $amounts;

    public ?VatRate $vatRate;

    public ?string $categoryId;

    /**
     * @param string $field the JSON path of the item, such as items[3]
     */
    private function __construct(public string $id, public int $position, ItemInput $input, Currency $currency, string $field)
    {
        $quantity = Quantity::fromDecimal($input->quantity, $field.'.quantity');
        $unitPrice = Money::fromDecimal($input->price->unitPrice, $currency, $field.'.unitPrice')->minor;
        $bound = LineAmountBound::compute($quantity, $unitPrice);

        $this->description = BoundedText::required($input->description, 200, $field.'.description');
        $this->quantityMilli = $quantity->milli;
        $this->unit = UnitOfMeasure::optionalFromCode($input->unit, $field.'.unit');
        $this->amounts = new LineAmounts(
            $unitPrice,
            self::bounded($input->price->discount ?? '0', $currency, $bound, $field.'.discount'),
            self::bounded($input->price->lineTotal, $currency, $bound, $field.'.lineTotal'),
        );
        $this->vatRate = VatRate::optionalFromCode($input->price->vatRate, $field.'.vatRate');
        $this->categoryId = null === $input->categoryId ? null : UuidFormat::canonical($input->categoryId, $field.'.categoryId');
    }

    /**
     * @param string $field the JSON path of the item, such as items[3]
     */
    public static function parse(string $id, int $position, ItemInput $input, Currency $currency, string $field): self
    {
        return new self($id, $position, $input, $currency, $field);
    }

    private static function bounded(string $decimal, Currency $currency, int $bound, string $field): int
    {
        $minor = Money::fromDecimal($decimal, $currency, $field)->minor;
        if ($minor > $bound) {
            throw ValidationFailed::forField($field, 'Cannot exceed quantity × unit price ('.Money::format($bound, $currency->minorDigits).').');
        }

        return $minor;
    }
}
