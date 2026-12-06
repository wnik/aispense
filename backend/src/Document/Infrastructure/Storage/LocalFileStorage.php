<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Storage;

use App\Document\Domain\File\FileStorage;
use DateTimeImmutable;
use FilesystemIterator;
use InvalidArgumentException;
use RuntimeException;
use SplFileInfo;

/**
 * Files in the shared documents folder (the same host folder for every replica). A file is
 * written to a temporary name, synced, then renamed, so a reader never sees half a file.
 * Every failure is a \RuntimeException.
 */
final readonly class LocalFileStorage implements FileStorage
{
    private const string KEY_PATTERN = '#^\d{4}/\d{2}/[0-9a-f-]{36}\.(jpg|png|pdf)$#D';
    private const string PART_SUFFIX = '.part';
    private const string SWEEP_POSITION = '.sweep-position';

    public function __construct(private string $documentsDir)
    {
    }

    public function put(string $storageKey, $content): void
    {
        $path = $this->pathOf($storageKey);
        $this->createFolder(\dirname($path));
        $partPath = $path.self::PART_SUFFIX;
        $target = fopen($partPath, 'x');
        if (false === $target) {
            throw new RuntimeException('The document file cannot be created.');
        }
        try {
            $this->copy($content, $target);
            if (!rename($partPath, $path)) {
                throw new RuntimeException('The document file cannot be stored.');
            }
        } catch (RuntimeException $failure) {
            $this->remove($partPath);

            throw $failure;
        } finally {
            fclose($target);
        }
    }

    public function delete(string $storageKey): void
    {
        $this->remove($this->pathOf($storageKey));
    }

    public function exists(string $storageKey): bool
    {
        return is_file($this->pathOf($storageKey));
    }

    public function nextKeysChangedBefore(DateTimeImmutable $month, DateTimeImmutable $before, int $limit): array
    {
        $folder = $month->format('Y/m');
        $directory = $this->folderPath($folder);
        if (!is_dir($directory) || $limit < 1) {
            return [];
        }
        $positionFile = $directory.'/'.self::SWEEP_POSITION;
        $names = new SweepWindow($this->readPosition($positionFile), $limit);
        foreach ($this->filesChangedBefore($directory, $before) as $name) {
            if (1 === preg_match(self::KEY_PATTERN, $folder.'/'.$name)) {
                $names->offer($name);
            }
        }
        $next = $names->names();
        $this->writePosition($positionFile, $next);

        return array_map(static fn (string $name): string => $folder.'/'.$name, $next);
    }

    public function removeUnfinishedBefore(DateTimeImmutable $month, DateTimeImmutable $before, int $limit): int
    {
        $directory = $this->folderPath($month->format('Y/m'));
        if (!is_dir($directory)) {
            return 0;
        }
        $removed = 0;
        foreach ($this->filesChangedBefore($directory, $before) as $name) {
            if ($removed >= $limit) {
                break;
            }
            if (str_ends_with($name, self::PART_SUFFIX)) {
                $this->remove($directory.'/'.$name);
                ++$removed;
            }
        }

        return $removed;
    }

    /**
     * Names of the files in the folder last changed before $before, in directory order.
     *
     * @return iterable<string>
     */
    private function filesChangedBefore(string $directory, DateTimeImmutable $before): iterable
    {
        foreach (new FilesystemIterator($directory) as $file) {
            if ($file instanceof SplFileInfo && $file->isFile() && $file->getMTime() < $before->getTimestamp()) {
                yield $file->getFilename();
            }
        }
    }

    private function readPosition(string $positionFile): ?string
    {
        $position = is_file($positionFile) ? file_get_contents($positionFile) : false;

        return false === $position || '' === $position ? null : $position;
    }

    /**
     * Remembers the last name handed out, so the next call continues after it.
     *
     * @param list<string> $names
     */
    private function writePosition(string $positionFile, array $names): void
    {
        $last = end($names);
        if (false === $last) {
            $this->remove($positionFile);

            return;
        }
        if (false === file_put_contents($positionFile, $last, \LOCK_EX)) {
            throw new RuntimeException('The sweep position cannot be stored.');
        }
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

    private function createFolder(string $directory): void
    {
        if (!is_dir($directory) && !mkdir($directory, 0o770, true) && !is_dir($directory)) {
            throw new RuntimeException('The document folder cannot be created.');
        }
    }

    private function remove(string $path): void
    {
        if (is_file($path) && !unlink($path) && is_file($path)) {
            throw new RuntimeException('The document file cannot be removed.');
        }
    }

    private function folderPath(string $folder): string
    {
        return rtrim($this->documentsDir, '/').'/'.$folder;
    }

    private function pathOf(string $storageKey): string
    {
        if (1 !== preg_match(self::KEY_PATTERN, $storageKey)) {
            throw new InvalidArgumentException('Not a storage key.');
        }

        return $this->folderPath($storageKey);
    }
}
