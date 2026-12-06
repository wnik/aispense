<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Clock;
use App\Document\Domain\Document\DocumentRepository;
use App\Document\Domain\File\FileStorage;
use App\Document\Domain\File\StoredFile;
use DateTimeImmutable;
use Psr\Log\LoggerInterface;

/**
 * Removes files no document refers to (left by a failed upload or delete) and unfinished writes.
 * Only files older than an hour are touched, so an upload in progress is never swept; each run
 * looks at a bounded number of files per month, continuing where the previous run stopped, so
 * successive runs reach every file of a month however many it holds.
 */
final readonly class SweepOrphanedFiles
{
    public const int MAX_FILES = 500;
    private const string MIN_AGE = '-1 hour';

    public function __construct(
        private FileStorage $storage,
        private DocumentRepository $documents,
        private Clock $clock,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @param list<DateTimeImmutable> $months any moment in each month to sweep
     *
     * @return array{checked: int, orphans: int, unfinished: int}
     */
    public function sweep(array $months, int $limit): array
    {
        $limit = max(1, min(self::MAX_FILES, $limit));
        $before = $this->clock->now()->modify(self::MIN_AGE);
        $result = ['checked' => 0, 'orphans' => 0, 'unfinished' => 0];
        foreach ($months as $month) {
            $keys = $this->storage->nextKeysChangedBefore($month, $before, $limit);
            $existing = array_flip($this->documents->existingIds(array_map(StoredFile::documentIdOf(...), $keys)));
            foreach ($keys as $key) {
                if (!isset($existing[StoredFile::documentIdOf($key)])) {
                    $this->storage->delete($key);
                    ++$result['orphans'];
                }
            }
            $result['checked'] += \count($keys);
            $result['unfinished'] += $this->storage->removeUnfinishedBefore($month, $before, $limit);
        }
        $this->logger->info('documents.orphans_swept', $result);

        return $result;
    }
}
