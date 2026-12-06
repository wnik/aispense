<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Shared\Domain\DomainRejection;
use App\Shared\Domain\RejectionKind;

final class IdempotencyKeyConflict extends DomainRejection
{
    public function __construct()
    {
        parent::__construct(RejectionKind::Conflict, 'idempotency_key_conflict', 'This idempotency key was already used for another file.');
    }
}
