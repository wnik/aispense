<?php

declare(strict_types=1);

namespace App\Document\Domain\File;

use App\Shared\Domain\DomainRejection;
use App\Shared\Domain\RejectionKind;

final class FileTooLarge extends DomainRejection
{
    public function __construct()
    {
        parent::__construct(RejectionKind::TooLarge, 'file_too_large', 'The file is larger than 10 MB.');
    }
}
