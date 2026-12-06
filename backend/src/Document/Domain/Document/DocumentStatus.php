<?php

declare(strict_types=1);

namespace App\Document\Domain\Document;

use App\Document\Domain\CodedEnum;

/**
 * Where a document is in its life. Stored as a TINYINT; document-ocr adds reading=3 and
 * to_review=4 without a schema change, so readers tolerate numbers they do not know yet.
 */
enum DocumentStatus: int
{
    use CodedEnum;

    public const string UNKNOWN_CODE = 'unknown';

    case DetailsMissing = 1;
    case Complete = 2;

    public function code(): string
    {
        return match ($this) {
            self::DetailsMissing => 'details_missing',
            self::Complete => 'complete',
        };
    }

    public static function codeOf(int $value): string
    {
        return self::tryFrom($value)?->code() ?? self::UNKNOWN_CODE;
    }
}
