<?php

declare(strict_types=1);

namespace App\Document\Domain\Category;

use App\Document\Domain\BoundedText;

final readonly class CategoryName
{
    private function __construct(public string $value)
    {
    }

    public static function fromInput(string $name): self
    {
        return new self(BoundedText::required($name, 50, 'name'));
    }
}
