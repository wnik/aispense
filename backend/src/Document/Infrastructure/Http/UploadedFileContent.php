<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http;

use App\Document\Application\FileContent;
use App\Document\Domain\File\IncomingFile;
use RuntimeException;
use Symfony\Component\HttpFoundation\File\UploadedFile;

/**
 * Adapter: a file PHP has already written to its temporary folder. Only the first bytes are read
 * for the type, the hash is computed from the file, and the content is handed on as a stream.
 */
final readonly class UploadedFileContent implements FileContent
{
    private const int HEAD_BYTES = 16;

    public function __construct(private UploadedFile $file)
    {
    }

    public function describe(): IncomingFile
    {
        $path = $this->file->getPathname();
        $stream = $this->stream();
        try {
            $head = (string) fread($stream, self::HEAD_BYTES);
        } finally {
            fclose($stream);
        }
        $hash = hash_file('sha256', $path, true);
        if (false === $hash) {
            throw new RuntimeException('The uploaded file cannot be read.');
        }

        return new IncomingFile((int) filesize($path), $head, $hash, $this->file->getClientOriginalName());
    }

    public function stream(): mixed
    {
        $stream = fopen($this->file->getPathname(), 'r');
        if (false === $stream) {
            throw new RuntimeException('The uploaded file cannot be read.');
        }

        return $stream;
    }
}
