<?php

declare(strict_types=1);

namespace App\Document\Domain\File;

use App\Shared\Domain\ValidationFailed;
use DateTimeImmutable;

/**
 * The file of a document: where it is stored, its size, its type checked by content, its
 * SHA-256 and the sanitised name the client gave it.
 */
final readonly class StoredFile
{
    public const int MAX_BYTES = 10_485_760;

    public function __construct(
        public string $storageKey,
        public int $sizeBytes,
        public MediaType $mediaType,
        public string $contentSha256,
        public ?string $originalName,
    ) {
    }

    public static function accept(string $documentId, DateTimeImmutable $now, IncomingFile $file): self
    {
        if ($file->sizeBytes > self::MAX_BYTES) {
            throw new FileTooLarge();
        }
        if ($file->sizeBytes <= 0) {
            throw ValidationFailed::forField('file', 'The file is empty.');
        }
        $mediaType = MediaType::fromSignature($file->head);

        return new self(
            $now->format('Y/m/').$documentId.'.'.$mediaType->extension(),
            $file->sizeBytes,
            $mediaType,
            $file->sha256,
            self::displayName($file->clientName),
        );
    }

    /**
     * The id of the document a storage key was made for ("2026/12/<id>.pdf" → "<id>").
     */
    public static function documentIdOf(string $storageKey): string
    {
        return pathinfo($storageKey, \PATHINFO_FILENAME);
    }

    public function sameContentAs(IncomingFile $file): bool
    {
        return hash_equals($this->contentSha256, $file->sha256);
    }

    private static function displayName(?string $clientName): ?string
    {
        if (null === $clientName || !mb_check_encoding($clientName, 'UTF-8')) {
            return null;
        }
        $base = basename(str_replace('\\', '/', $clientName));
        $name = trim((string) preg_replace('/[\p{Cc}\p{Cf}]/u', '', $base));
        if ('' === $name || '.' === $name || '..' === $name) {
            return null;
        }

        return mb_substr($name, 0, 255);
    }
}
