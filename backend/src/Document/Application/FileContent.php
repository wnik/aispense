<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\File\IncomingFile;

/**
 * Port: an uploaded file as the use case sees it: its description and a stream of its bytes,
 * so it is never buffered whole in memory.
 */
interface FileContent
{
    public function describe(): IncomingFile;

    /**
     * @return resource
     */
    public function stream(): mixed;
}
