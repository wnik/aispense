<?php

declare(strict_types=1);

namespace App\Tests\Architecture;

use App\Document\Domain\Document\Document;
use App\Document\Domain\Document\DocumentStatus;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use ReflectionEnum;
use ReflectionNamedType;
use ReflectionProperty;
use SplFileInfo;

/**
 * The stored status leaves room for statuses a later feature (document-ocr) adds as new numbers
 * without a schema change: the enum is int-backed with explicit values, the aggregate keeps the
 * raw number, and the only way from a stored number to an API value is the tolerant mapping
 * that falls back to "unknown" instead of failing.
 */
#[CoversNothing]
final class DocumentStatusStorageTest extends TestCase
{
    private const string SRC = __DIR__.'/../../src';
    private const string STATUS_FILE = self::SRC.'/Document/Domain/Document/DocumentStatus.php';

    #[Test]
    public function theStatusIsAnIntBackedEnumWithExplicitValues(): void
    {
        $enum = new ReflectionEnum(DocumentStatus::class);

        self::assertSame('int', (string) $enum->getBackingType());
        $values = [];
        foreach (DocumentStatus::cases() as $case) {
            $values[$case->name] = $case->value;
        }
        self::assertSame(['DetailsMissing' => 1, 'Complete' => 2], $values);
    }

    #[Test]
    public function theAggregateKeepsTheStoredNumberSoAnyNumberLoads(): void
    {
        $type = (new ReflectionProperty(Document::class, 'status'))->getType();

        self::assertInstanceOf(ReflectionNamedType::class, $type);
        self::assertSame('int', $type->getName());
    }

    #[Test]
    public function aStoredNumberBecomesAnApiValueOnlyThroughTheTolerantMapping(): void
    {
        $statusSource = file_get_contents(self::STATUS_FILE);
        self::assertIsString($statusSource);
        self::assertMatchesRegularExpression(
            '/function codeOf\(int \$value\): string\s*\{\s*return self::tryFrom\(\$value\)\?->code\(\) \?\? self::UNKNOWN_CODE;/',
            $statusSource,
        );

        foreach ($this->sourceFiles() as $path) {
            $source = file_get_contents($path);
            self::assertIsString($source);
            self::assertDoesNotMatchRegularExpression(
                '/DocumentStatus::(tryFrom|from)\(/',
                $source,
                \sprintf('%s maps a stored status strictly; use DocumentStatus::codeOf().', $path),
            );
        }
    }

    /**
     * @return list<string>
     */
    private function sourceFiles(): array
    {
        $paths = [];
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator(self::SRC, RecursiveDirectoryIterator::SKIP_DOTS)) as $file) {
            if ($file instanceof SplFileInfo && 'php' === $file->getExtension()) {
                $paths[] = $file->getPathname();
            }
        }

        return $paths;
    }
}
