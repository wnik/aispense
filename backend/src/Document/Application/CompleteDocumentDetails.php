<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Category\CategoryNotFound;
use App\Document\Domain\Category\CategoryRepository;
use App\Document\Domain\Clock;
use App\Document\Domain\Document\Document;
use App\Document\Domain\Vendor\VendorNotFound;
use App\Document\Domain\Vendor\VendorRepository;
use DateTimeImmutable;
use Psr\Log\LoggerInterface;

/**
 * Sets the expense details of an owned document; complete details make it an expense. Usable
 * by any caller (the API now, a reading process later), it takes no HTTP or session types.
 */
final readonly class CompleteDocumentDetails
{
    public function __construct(
        private OwnedDocuments $documents,
        private VendorRepository $vendors,
        private CategoryRepository $categories,
        private Clock $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function complete(int $ownerId, string $documentId, DetailsInput $input): Document
    {
        $details = $input->toDetails($this->clock->today());
        $document = $this->documents->change($ownerId, $documentId, function (Document $document, DateTimeImmutable $now) use ($ownerId, $details): void {
            if (!$this->vendors->exists((string) $details->vendorId, $ownerId)) {
                throw new VendorNotFound();
            }
            if (null === $this->categories->findVisible((string) $details->categoryId, $ownerId)) {
                throw new CategoryNotFound();
            }
            $document->completeDetails($details, $now);
        });
        $this->logger->info('document.details_completed', ['documentId' => $document->documentId(), 'ownerId' => $ownerId]);

        return $document;
    }
}
