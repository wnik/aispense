<?php

declare(strict_types=1);

namespace App\Document\Application;

/**
 * Port: runs a multi-step write as one transaction, rolled back when the work throws.
 */
interface TransactionRunner
{
    /**
     * @template T
     *
     * @param callable(): T $work
     *
     * @return T
     */
    public function run(callable $work): mixed;
}
