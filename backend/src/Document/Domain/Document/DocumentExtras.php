<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\BoundedText;
use App\Document\Domain\Vendor\Address;

/**
 * The optional data a real document carries: its number, further dates, the payment method,
 * the place of purchase and the buyer.
 */
final readonly class DocumentExtras
{
    public function __construct(
        public ?string $documentNumber = null,
        public DocumentDates $dates = new DocumentDates(),
        public ?PaymentMethod $paymentMethod = null,
        public Address $placeOfPurchase = new Address(),
        public Buyer $buyer = new Buyer(),
    ) {
    }

    public function withDocumentNumber(?string $documentNumber): self
    {
        return new self(BoundedText::optional($documentNumber, 64, 'documentNumber'), $this->dates, $this->paymentMethod, $this->placeOfPurchase, $this->buyer);
    }

    public function withDates(DocumentDates $dates): self
    {
        return new self($this->documentNumber, $dates, $this->paymentMethod, $this->placeOfPurchase, $this->buyer);
    }

    public function withPaymentMethod(?PaymentMethod $paymentMethod): self
    {
        return new self($this->documentNumber, $this->dates, $paymentMethod, $this->placeOfPurchase, $this->buyer);
    }

    public function withPlaceOfPurchase(Address $placeOfPurchase): self
    {
        return new self($this->documentNumber, $this->dates, $this->paymentMethod, $placeOfPurchase, $this->buyer);
    }

    public function withBuyer(Buyer $buyer): self
    {
        return new self($this->documentNumber, $this->dates, $this->paymentMethod, $this->placeOfPurchase, $buyer);
    }
}
