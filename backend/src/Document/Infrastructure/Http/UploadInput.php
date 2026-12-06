<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Domain\Document\DocumentKind;
use App\Document\Domain\File\FileTooLarge;
use App\Document\Domain\File\StoredFile;
use App\Shared\Infrastructure\Http\ApiProblem;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\Request;

/**
 * Reads the multipart upload request: exactly one "file", an optional "kind" (default receipt) and
 * the Idempotency-Key header. A body PHP dropped because it exceeded post_max_size, or a file over
 * upload_max_filesize, is "file too large".
 */
final class UploadInput
{
    public static function file(Request $request): UploadedFileContent
    {
        $file = $request->files->all()['file'] ?? null;
        if (null === $file && $request->server->getInt('CONTENT_LENGTH') > StoredFile::MAX_BYTES) {
            throw new FileTooLarge();
        }
        if (!$file instanceof UploadedFile) {
            throw ApiProblem::invalid('file', null === $file ? 'Attach one file.' : 'Attach exactly one file.');
        }
        if (\in_array($file->getError(), [\UPLOAD_ERR_INI_SIZE, \UPLOAD_ERR_FORM_SIZE], true)) {
            throw new FileTooLarge();
        }
        if (!$file->isValid()) {
            throw ApiProblem::invalid('file', 'The file did not arrive completely. Try again.');
        }

        return new UploadedFileContent($file);
    }

    public static function kind(Request $request): DocumentKind
    {
        $kind = $request->request->all()['kind'] ?? null;
        if (null === $kind) {
            return DocumentKind::Receipt;
        }

        return \is_string($kind) ? DocumentKind::fromCode($kind, 'kind') : throw ApiProblem::invalid('kind', 'Must be a single value.');
    }

    public static function idempotencyKey(Request $request): string
    {
        return $request->headers->get('Idempotency-Key') ?? throw ApiProblem::invalid('Idempotency-Key', 'Send a UUID in the Idempotency-Key header.');
    }
}
