<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Storage;

use App\Document\Domain\File\FileStorage;
use DateTimeImmutable;
use FilesystemIterator;
use InvalidArgumentException;
use RuntimeException;
use SplFileInfo;
use Symfony\Component\Filesystem\Filesystem;

/**
 * Files in the shared documents folder (the same host folder for every replica). A file is
 * written to a temporary name, synced, then renamed, so a reader never sees half a file.
 * Every failure is a \RuntimeException.
 */
final readonly class LocalFileStorage implements FileStorage
{
    private const string KEY_PATTERN = '#^\d{4}/\d{2}/[0-9a-f-]{36}\.(jpg|png|pdf)$#D';
    private const string PART_SUFFIX = '.part';

    private Filesystem $filesystem;

    public function __construct(private string $documentsDir)
    {
        $this->filesystem = new Filesystem();
    }

    public function put(string $storageKey, $content): void
    {
        $path = $this->pathOf($storageKey);
        $this->filesystem->mkdir(\dirname($path), 0o770);
        $partPath = $path.self::PART_SUFFIX;
        $target = fopen($partPath, 'x');
        if (false === $target) {
            throw new RuntimeException('The document file cannot be created.');
        }
        try {
            $this->copy($content, $target);
            $this->filesystem->rename($partPath, $path);
        } catch (RuntimeException $failure) {
            $this->filesystem->remove($partPath);

            throw $failure;
        } finally {
            fclose($target);
        }
    }

    public function delete(string $storageKey): void
    {
        $this->filesystem->remove($this->pathOf($storageKey));
    }

    public function exists(string $storageKey): bool
    {
        return is_file($this->pathOf($storageKey));
    }

    public function keysChangedBefore(DateTimeImmutable $month, DateTimeImmutable $before, int $limit): array
    {
        $folder = $month->format('Y/m');
        $keys = [];
        foreach ($this->filesChangedBefore($folder, $before, $limit, false) as $fileName) {
            $keys[] = $folder.'/'.$fileName;
        }

        return $keys;
    }

    public function removeUnfinishedBefore(DateTimeImmutable $month, DateTimeImmutable $before, int $limit): int
    {
        $folder = $month->format('Y/m');
        $removed = 0;
        foreach ($this->filesChangedBefore($folder, $before, $limit, true) as $fileName) {
            $this->filesystem->remove(rtrim($this->documentsDir, '/').'/'.$folder.'/'.$fileName);
            ++$removed;
        }

        return $removed;
    }

    /**
     * Names of up to $limit files in the folder changed before $before: storage keys, or (when
     * $unfinished) the ".part" files of interrupted writes.
     *
     * @return list<string>
     */
    private function filesChangedBefore(string $folder, DateTimeImmutable $before, int $limit, bool $unfinished): array
    {
        $directory = rtrim($this->documentsDir, '/').'/'.$folder;
        if (!is_dir($directory) || $limit < 1) {
            return [];
        }
        $names = [];
        foreach (new FilesystemIterator($directory) as $file) {
            if ($file instanceof SplFileInfo && $this->isSweepable($file, $folder, $before, $unfinished)) {
                $names[] = $file->getFilename();
            }
            if (\count($names) >= $limit) {
                break;
            }
        }

        return $names;
    }

    private function isSweepable(SplFileInfo $file, string $folder, DateTimeImmutable $before, bool $unfinished): bool
    {
        if (!$file->isFile() || $file->getMTime() >= $before->getTimestamp()) {
            return false;
        }
        $name = $file->getFilename();

        return $unfinished ? str_ends_with($name, self::PART_SUFFIX) : 1 === preg_match(self::KEY_PATTERN, $folder.'/'.$name);
    }

    /**
     * @param resource $source
     * @param resource $target
     */
    private function copy($source, $target): void
    {
        if (false === stream_copy_to_stream($source, $target) || !fflush($target) || !fsync($target)) {
            throw new RuntimeException('The document file cannot be written.');
        }
    }

    private function pathOf(string $storageKey): string
    {
        if (1 !== preg_match(self::KEY_PATTERN, $storageKey)) {
            throw new InvalidArgumentException('Not a storage key.');
        }

        return rtrim($this->documentsDir, '/').'/'.$storageKey;
    }
}
