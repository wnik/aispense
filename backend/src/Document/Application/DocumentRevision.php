<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Document\DocumentExtras;
use App\Document\Domain\Document\DocumentKind;
use Closure;

/**
 * A partial change of a document (merge-patch): a new kind and/or changes of its optional data,
 * each applied to the current data, so fields the client did not send stay as they are.
 */
final readonly class DocumentRevision
{
    /**
     * @param list<Closure(DocumentExtras): DocumentExtras> $extrasChanges
     */
    public function __construct(
        public ?DocumentKind $kind,
        public array $extrasChanges,
    ) {
    }
}
