<?php

declare(strict_types=1);

namespace App\Tests\Integration\Document;

use App\Tests\Integration\Support\SampleFiles;

/**
 * app:documents:sweep-orphans removes stored files without a document and unfinished uploads,
 * once they are older than an hour, and keeps every file a document references.
 */
final class SweepOrphanedFilesTest extends DocumentTestCase
{
    public function testOldOrphansAndUnfinishedUploadsAreRemovedAndReferencedFilesKept(): void
    {
        $this->signInAsNewUser('anna@example.com');
        $id = $this->uploadDocument(SampleFiles::png());
        $kept = glob($this->documentsDir().'/*/*/'.$id.'.png');
        self::assertIsArray($kept);
        self::assertCount(1, $kept);
        $folder = \dirname($kept[0]);
        $orphan = $folder.'/01937a4e-0000-7000-8000-000000000001.pdf';
        $unfinished = $folder.'/01937a4e-0000-7000-8000-000000000002.png.part';
        $fresh = $folder.'/01937a4e-0000-7000-8000-000000000003.png';
        foreach ([$orphan, $unfinished, $fresh] as $file) {
            file_put_contents($file, 'x');
        }
        $twoHoursAgo = time() - 7200;
        foreach ([$kept[0], $orphan, $unfinished] as $file) {
            touch($file, $twoHoursAgo);
        }

        $tester = $this->runCommand('app:documents:sweep-orphans');

        self::assertSame(0, $tester->getStatusCode(), $tester->getDisplay());
        self::assertStringContainsString('removed 1 orphaned and 1 unfinished', $tester->getDisplay());
        self::assertFileExists($kept[0]);
        self::assertFileExists($fresh, 'A file younger than an hour may belong to an upload in progress.');
        self::assertFileDoesNotExist($orphan);
        self::assertFileDoesNotExist($unfinished);
    }

    public function testSuccessiveRunsReachAnOrphanBeyondTheLimit(): void
    {
        $this->signInAsNewUser('anna@example.com');
        $referenced = [];
        for ($index = 0; $index < 3; ++$index) {
            $files = glob($this->documentsDir().'/*/*/'.$this->uploadDocument(SampleFiles::png((string) $index)).'.png');
            self::assertIsArray($files);
            self::assertCount(1, $files);
            $referenced[] = $files[0];
        }
        $folder = \dirname($referenced[0] ?? self::fail('No file was stored.'));
        $orphan = $folder.'/ffffffff-0000-7000-8000-000000000001.pdf';
        file_put_contents($orphan, 'x');
        foreach ([...$referenced, $orphan] as $file) {
            touch($file, time() - 7200);
        }
        $month = ['--month' => [str_replace('/', '-', substr($folder, -7))], '--limit' => '2'];

        $first = $this->runCommand('app:documents:sweep-orphans', $month);
        self::assertStringContainsString('Checked 2 files: removed 0 orphaned', $first->getDisplay());
        self::assertFileExists($orphan, 'The two first files are referenced; the orphan is beyond the limit.');

        $second = $this->runCommand('app:documents:sweep-orphans', $month);
        self::assertStringContainsString('Checked 2 files: removed 1 orphaned', $second->getDisplay());
        self::assertFileDoesNotExist($orphan);

        $third = $this->runCommand('app:documents:sweep-orphans', $month);
        self::assertStringContainsString('Checked 2 files: removed 0 orphaned', $third->getDisplay(), 'After the end of the folder the sweep starts again.');
        foreach ($referenced as $file) {
            self::assertFileExists($file);
        }
    }

    public function testAMonthCanBeChosenAndAMalformedOneIsRefused(): void
    {
        $tester = $this->runCommand('app:documents:sweep-orphans', ['--month' => ['2020-01'], '--limit' => '10']);
        self::assertSame(0, $tester->getStatusCode(), $tester->getDisplay());
        self::assertStringContainsString('Checked 0 files', $tester->getDisplay());

        $tester = $this->runCommand('app:documents:sweep-orphans', ['--month' => ['2020-13']]);
        self::assertSame(2, $tester->getStatusCode());

        $tester = $this->runCommand('app:documents:sweep-orphans', ['--limit' => '501']);
        self::assertSame(2, $tester->getStatusCode());
    }
}
