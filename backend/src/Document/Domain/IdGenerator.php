<?php

declare(strict_types=1);

namespace App\Document\Domain;

/**
 * Port: new identifiers (UUID v7, canonical lower-case text), time-ordered.
 */
interface IdGenerator
{
    public function next(): string;
}
