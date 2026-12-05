<?php

declare(strict_types=1);

namespace App\Tests\Architecture;

use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/**
 * Every top-level folder in src/ is a bounded context (or the Shared kernel) that
 * deptrac.contexts.yaml knows, and every context has the hexagonal layer folders only.
 */
#[CoversNothing]
final class BoundedContextsTest extends TestCase
{
    private const string SRC = __DIR__.'/../../src';
    private const string CONTEXTS_CONFIG = __DIR__.'/../../deptrac.contexts.yaml';
    private const array LAYERS = ['Domain', 'Application', 'Infrastructure', 'Contract'];

    #[Test]
    public function everySourceFolderIsADeclaredContext(): void
    {
        $declared = $this->declaredContexts();

        foreach ($this->foldersIn(self::SRC) as $context) {
            self::assertContains(
                $context,
                $declared,
                \sprintf('src/%s is not a declared bounded context: add it to deptrac.contexts.yaml.', $context),
            );
        }
    }

    #[Test]
    public function contextsContainOnlyHexagonalLayers(): void
    {
        foreach ($this->foldersIn(self::SRC) as $context) {
            foreach ($this->foldersIn(self::SRC.'/'.$context) as $layer) {
                self::assertContains(
                    $layer,
                    self::LAYERS,
                    \sprintf('src/%s/%s: a context holds only %s.', $context, $layer, implode(', ', self::LAYERS)),
                );
            }
        }
    }

    /**
     * @return list<string>
     */
    private function foldersIn(string $path): array
    {
        $folders = glob($path.'/*', \GLOB_ONLYDIR);
        self::assertIsArray($folders);

        return array_map(basename(...), $folders);
    }

    /**
     * @return list<string>
     */
    private function declaredContexts(): array
    {
        $config = file_get_contents(self::CONTEXTS_CONFIG);
        self::assertIsString($config);
        preg_match_all('/^\s+- name: (\w+)$/m', $config, $matches);

        return array_values(array_filter(
            $matches[1],
            static fn (string $layer): bool => !str_ends_with($layer, 'Contract'),
        ));
    }
}
