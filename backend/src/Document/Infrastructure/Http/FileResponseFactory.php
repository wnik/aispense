<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Domain\File\MediaType;
use App\Document\Domain\File\StoredFile;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\Response;

/**
 * The response that delivers a stored file after the access check. In production nginx sends the
 * bytes from the shared folder (X-Accel-Redirect to an internal location); in dev PHP streams them.
 * Both carry the same protective headers; nginx repeats them in the internal location.
 */
final readonly class FileResponseFactory
{
    public const string X_ACCEL = 'x_accel';
    public const string INTERNAL_LOCATION = '/_documents/';

    public function __construct(
        private string $documentsDir,
        private string $fileDelivery,
    ) {
    }

    public function deliver(StoredFile $file, string $disposition): Response
    {
        $response = self::X_ACCEL === $this->fileDelivery
            ? new Response('', Response::HTTP_OK, ['X-Accel-Redirect' => self::INTERNAL_LOCATION.$file->storageKey])
            : new BinaryFileResponse(rtrim($this->documentsDir, '/').'/'.$file->storageKey, Response::HTTP_OK, [], false, null, false, false);
        $response->headers->set('Content-Type', $file->mediaType->mimeType());
        $response->headers->set('Content-Disposition', self::disposition($file, $disposition));
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Content-Security-Policy', self::contentSecurityPolicy($file->mediaType));

        return $response;
    }

    private static function disposition(StoredFile $file, string $disposition): string
    {
        $fallbackName = 'document.'.$file->mediaType->extension();
        $name = $file->originalName ?? $fallbackName;
        $asciiName = (string) preg_replace('/[^\x20-\x7E]|[%\/\\\\"]/', '_', $name);

        return HeaderUtils::makeDisposition($disposition, $name, '' === trim($asciiName, '_ ') ? $fallbackName : $asciiName);
    }

    private static function contentSecurityPolicy(MediaType $mediaType): string
    {
        if (MediaType::Pdf === $mediaType) {
            // Browsers refuse to render a sandboxed PDF.
            return "default-src 'none'; frame-ancestors 'none'";
        }

        return "default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox";
    }
}
