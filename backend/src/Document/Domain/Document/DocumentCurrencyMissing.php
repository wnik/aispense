<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Shared\Domain\DomainRejection;
use App\Shared\Domain\RejectionKind;

final class DocumentCurrencyMissing extends DomainRejection
{
    public function __construct()
    {
        parent::__construct(RejectionKind::Conflict, 'document_currency_missing', 'Enter the document details (amount and currency) before its lines.');
    }
}
