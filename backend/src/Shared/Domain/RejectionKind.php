<?php

declare(strict_types=1);

namespace App\Shared\Domain;

/**
 * Why the domain refused a request. The HTTP adapter maps each kind to one status code.
 */
enum RejectionKind
{
    case Invalid;
    case NotFound;
    case Conflict;
    case TooLarge;
    case UnsupportedType;
}
