<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Id;

use App\Document\Domain\IdGenerator;
use Symfony\Component\Uid\UuidV7;

final class SymfonyUuidV7Generator implements IdGenerator
{
    public function next(): string
    {
        return (new UuidV7())->toRfc4122();
    }
}
