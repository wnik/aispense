<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Category\CategoryNotFound;
use App\Document\Domain\Category\CategoryRepository;
use App\Document\Domain\Document\Document;
use App\Document\Domain\IdGenerator;
use App\Document\Domain\Lines\DocumentLines;
use App\Document\Domain\Lines\DocumentLinesRepository;
use App\Document\Domain\Lines\ItemInput;
use App\Document\Domain\Lines\VatLineInput;
use DateTimeImmutable;
use Psr\Log\LoggerInterface;

/**
 * Replaces the line items and the VAT breakdown of an owned document as a whole, in one
 * transaction and a constant number of statements. Usable without HTTP (document-ocr adds
 * items through it later).
 */
final readonly class ReplaceDocumentLines
{
    public function __construct(
        private OwnedDocuments $documents,
        private DocumentLinesRepository $lines,
        private CategoryRepository $categories,
        private IdGenerator $ids,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @param list<ItemInput>    $items
     * @param list<VatLineInput> $vatLines
     */
    public function replace(int $ownerId, string $documentId, array $items, array $vatLines): Document
    {
        $itemCount = 0;
        $document = $this->documents->change($ownerId, $documentId, function (Document $document, DateTimeImmutable $now) use ($ownerId, $items, $vatLines, &$itemCount): void {
            $lines = DocumentLines::parse($items, $vatLines, $document->currencyForLines(), $this->ids);
            $categoryIds = $lines->categoryIds();
            if (\count($categoryIds) !== $this->categories->countVisible($categoryIds, $ownerId)) {
                throw new CategoryNotFound();
            }
            $this->lines->replace($document->documentId(), $lines);
            $document->touch($now);
            $itemCount = \count($lines->items);
        });
        $this->logger->info('document.lines_replaced', ['documentId' => $document->documentId(), 'ownerId' => $ownerId, 'itemCount' => $itemCount]);

        return $document;
    }
}
