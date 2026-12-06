<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Storage;

use SplMaxHeap;

/**
 * The next $limit file names in name order after a position, wrapping round to the first names
 * once the end of the folder is reached; fed one name at a time, it keeps only $limit names in
 * memory however large the folder is.
 */
final class SweepWindow
{
    /** @var SplMaxHeap<string> the smallest names after the position */
    private SplMaxHeap $afterPosition;

    /** @var SplMaxHeap<string> the smallest names up to the position, for the wrap-round */
    private SplMaxHeap $fromStart;

    public function __construct(private readonly ?string $position, private readonly int $limit)
    {
        $this->afterPosition = new SplMaxHeap();
        $this->fromStart = new SplMaxHeap();
    }

    public function offer(string $name): void
    {
        $heap = null !== $this->position && $name <= $this->position ? $this->fromStart : $this->afterPosition;
        $heap->insert($name);
        if ($heap->count() > $this->limit) {
            $heap->extract();
        }
    }

    /**
     * @return list<string> the names after the position, then the first names, at most $limit
     */
    public function names(): array
    {
        return \array_slice([...self::ascending($this->afterPosition), ...self::ascending($this->fromStart)], 0, $this->limit);
    }

    /**
     * @param SplMaxHeap<string> $heap
     *
     * @return list<string>
     */
    private static function ascending(SplMaxHeap $heap): array
    {
        $names = iterator_to_array(clone $heap, false);

        return array_reverse($names);
    }
}
