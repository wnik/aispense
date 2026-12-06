<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use RuntimeException;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/**
 * Small but genuine document files for upload tests, written to temporary files.
 */
final class SampleFiles
{
    public static function png(string $marker = ''): string
    {
        return "\x89PNG\r\n\x1A\n\x00\x00\x00\x0DIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xDE".$marker;
    }

    public static function jpeg(string $marker = ''): string
    {
        return "\xFF\xD8\xFF\xE0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xFF\xD9".$marker;
    }

    public static function pdf(string $marker = ''): string
    {
        return "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n".$marker;
    }

    /**
     * A file the client sends; the name is what the client claims, the content decides the type.
     */
    public static function uploaded(string $content, string $clientName): UploadedFile
    {
        $path = tempnam(sys_get_temp_dir(), 'upload');
        if (false === $path || false === file_put_contents($path, $content)) {
            throw new RuntimeException('Cannot write the sample file.');
        }

        return new UploadedFile($path, $clientName, null, null, true);
    }
}
