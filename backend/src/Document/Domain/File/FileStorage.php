<?php

declare(strict_types=1);

namespace App\Document\Domain\File;

use DateTimeImmutable;

/**
 * Port: the one shared place where document files live, addressed by storage key.
 */
interface FileStorage
{
    /**
     * Streams the content into the storage under the key; the file is complete or absent.
     *
     * @param resource $content
     */
    public function put(string $storageKey, $content): void;

    public function delete(string $storageKey): void;

    public function exists(string $storageKey): bool;

    /**
     * The next $limit keys, in key order, of the complete files stored in the month of $month and
     * last changed before $before. Each call continues after the last key the previous call for
     * that month returned and wraps round at the end, so repeated calls reach every file.
     *
     * @return list<string>
     */
    public function nextKeysChangedBefore(DateTimeImmutable $month, DateTimeImmutable $before, int $limit): array;

    /**
     * Removes up to $limit unfinished writes in the month of $month left since before $before;
     * returns how many it removed.
     */
    public function removeUnfinishedBefore(DateTimeImmutable $month, DateTimeImmutable $before, int $limit): int;
}
