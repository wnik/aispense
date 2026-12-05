<?php

declare(strict_types=1);

namespace App\Tests\Architecture;

use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;

/**
 * Behaviour is verified through the real application only: integration tests boot the kernel
 * and use real HTTP, console and database; there are no unit tests and no test doubles of
 * our own code. tests/Architecture holds static rules like this one.
 */
#[CoversNothing]
final class TestStrategyTest extends TestCase
{
    private const string TESTS = __DIR__.'/..';
    private const array SUITES = ['Architecture', 'Integration'];
    private const string DOUBLES = '/\b(createMock|createStub|createPartialMock|createConfiguredMock|createConfiguredStub|getMockBuilder|getMockForAbstractClass|prophesize)\s*\(/';

    #[Test]
    public function testsAreOnlyArchitectureOrIntegrationTests(): void
    {
        $paths = glob(self::TESTS.'/*', \GLOB_ONLYDIR);
        self::assertIsArray($paths);
        $folders = array_map(basename(...), $paths);

        self::assertSame([], array_values(array_diff($folders, self::SUITES)), 'tests/ holds only Architecture/ and Integration/.');
    }

    #[Test]
    public function integrationTestsBootTheRealKernel(): void
    {
        foreach ($this->phpFiles(self::TESTS.'/Integration') as $file) {
            $class = $this->classOf($file);
            if (!str_ends_with($class, 'Test')) {
                continue;
            }
            self::assertTrue(
                is_subclass_of($class, KernelTestCase::class),
                \sprintf('%s must extend ApiTestCase or another KernelTestCase: integration tests run the real application.', $class),
            );
        }
    }

    #[Test]
    public function noTestReplacesOurCodeWithADouble(): void
    {
        foreach ($this->phpFiles(self::TESTS) as $file) {
            if (__FILE__ === $file->getRealPath()) {
                continue;
            }
            self::assertDoesNotMatchRegularExpression(
                self::DOUBLES,
                (string) file_get_contents($file->getPathname()),
                \sprintf('%s uses a test double: verify the real behaviour instead (fake only external services, at their HTTP boundary).', $file->getPathname()),
            );
        }
    }

    /**
     * @return iterable<SplFileInfo>
     */
    private function phpFiles(string $directory): iterable
    {
        $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($directory, RecursiveDirectoryIterator::SKIP_DOTS));
        foreach ($files as $file) {
            if ($file instanceof SplFileInfo && 'php' === $file->getExtension()) {
                yield $file;
            }
        }
    }

    private function classOf(SplFileInfo $file): string
    {
        $relative = substr((string) $file->getRealPath(), \strlen((string) realpath(self::TESTS)) + 1, -4);

        return 'App\\Tests\\'.str_replace('/', '\\', $relative);
    }
}
