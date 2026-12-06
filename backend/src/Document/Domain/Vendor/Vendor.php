<?php

declare(strict_types=1);

namespace App\Document\Domain\Vendor;

use App\Document\Domain\BoundedText;
use DateTimeImmutable;

/**
 * A seller of one owner. Deduplicated by tax id when it has one, else by its name key.
 */
final class Vendor
{
    private readonly string $name;

    private readonly string $nameKey;

    private readonly ?string $taxId;

    private readonly ?string $untaxedNameKey;

    private readonly Address $address;

    private function __construct(
        private readonly string $id,
        private readonly int $ownerId,
        VendorDraft $draft,
        private readonly DateTimeImmutable $createdAt,
    ) {
        $this->name = $draft->name;
        $this->nameKey = $draft->nameKey();
        $this->taxId = $draft->taxId?->value;
        $this->address = $draft->address;
        $this->untaxedNameKey = null === $this->taxId ? $this->nameKey : null;
    }

    public static function register(string $id, int $ownerId, VendorDraft $draft, DateTimeImmutable $now): self
    {
        return new self($id, $ownerId, $draft, $now);
    }

    public function vendorId(): string
    {
        return $this->id;
    }

    public function ownerId(): int
    {
        return $this->ownerId;
    }

    public function name(): string
    {
        return $this->name;
    }

    public function taxId(): ?string
    {
        return $this->taxId;
    }

    public function address(): Address
    {
        return $this->address;
    }

    public function createdAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function untaxedNameKey(): ?string
    {
        return $this->untaxedNameKey;
    }

    public static function nameKeyOf(string $name): string
    {
        return mb_strtolower(BoundedText::required($name, 200, 'name'));
    }
}
