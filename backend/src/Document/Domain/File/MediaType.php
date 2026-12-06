<?php

declare(strict_types=1);

namespace App\Document\Domain\File;

/**
 * The accepted file types, recognised by their leading bytes (never by the name or the
 * client's Content-Type). Stored as TINYINT; the numbers are never reused.
 */
enum MediaType: int
{
    case Jpeg = 1;
    case Png = 2;
    case Pdf = 3;

    private const array SIGNATURES = [
        "\xFF\xD8\xFF" => self::Jpeg,
        "\x89PNG\r\n\x1A\n" => self::Png,
        '%PDF-' => self::Pdf,
    ];

    public static function fromSignature(string $head): self
    {
        foreach (self::SIGNATURES as $signature => $type) {
            if (str_starts_with($head, $signature)) {
                return $type;
            }
        }

        throw new UnsupportedMediaType();
    }

    public function extension(): string
    {
        return match ($this) {
            self::Jpeg => 'jpg',
            self::Png => 'png',
            self::Pdf => 'pdf',
        };
    }

    public function mimeType(): string
    {
        return match ($this) {
            self::Jpeg => 'image/jpeg',
            self::Png => 'image/png',
            self::Pdf => 'application/pdf',
        };
    }
}
