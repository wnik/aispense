<?php

declare(strict_types=1);

namespace App\Document\Domain\File;

use App\Shared\Domain\DomainRejection;
use App\Shared\Domain\RejectionKind;

final class UnsupportedMediaType extends DomainRejection
{
    public function __construct()
    {
        parent::__construct(RejectionKind::UnsupportedType, 'unsupported_media_type', 'Upload a JPEG, PNG or PDF file.');
    }
}
