<?php

declare(strict_types=1);

namespace App\Shared\Domain;

/**
 * The resource does not exist or belongs to another owner; both look the same to the client.
 */
abstract class ResourceNotFound extends DomainRejection
{
    public function __construct()
    {
        parent::__construct(RejectionKind::NotFound, 'not_found', 'Not Found');
    }
}
