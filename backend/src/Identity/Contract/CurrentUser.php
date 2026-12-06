<?php

declare(strict_types=1);

namespace App\Identity\Contract;

/**
 * The signed-in user of the current request, for other contexts.
 */
interface CurrentUser
{
    /**
     * The id of the signed-in user (users.id).
     */
    public function userId(): int;
}
