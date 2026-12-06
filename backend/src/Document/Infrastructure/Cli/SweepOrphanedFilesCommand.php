<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Cli;

use App\Document\Application\SweepOrphanedFiles;
use App\Document\Domain\Clock;
use DateTimeImmutable;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Removes stored files no document refers to, month folder by month folder:
 *
 *     bin/console app:documents:sweep-orphans --month=2026-11 --month=2026-12 --limit=500
 *
 * Without --month it sweeps the current and the previous month.
 */
#[AsCommand(name: 'app:documents:sweep-orphans', description: 'Removes stored document files that no document refers to.')]
final class SweepOrphanedFilesCommand extends Command
{
    public function __construct(
        private readonly SweepOrphanedFiles $sweeper,
        private readonly Clock $clock,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('month', null, InputOption::VALUE_REQUIRED | InputOption::VALUE_IS_ARRAY, 'A month to sweep, YYYY-MM.')
            ->addOption('limit', null, InputOption::VALUE_REQUIRED, \sprintf('Files to look at per month, 1-%d.', SweepOrphanedFiles::MAX_FILES), (string) SweepOrphanedFiles::MAX_FILES);
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $months = $this->months($input->getOption('month'));
        $limit = filter_var($input->getOption('limit'), \FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => SweepOrphanedFiles::MAX_FILES]]);
        if (null === $months || !\is_int($limit)) {
            $output->writeln(\sprintf('<error>Use --month=YYYY-MM and --limit between 1 and %d.</error>', SweepOrphanedFiles::MAX_FILES));

            return Command::INVALID;
        }
        $result = $this->sweeper->sweep($months, $limit);
        $output->writeln(\sprintf(
            'Checked %d files: removed %d orphaned and %d unfinished.',
            $result['checked'],
            $result['orphans'],
            $result['unfinished'],
        ));

        return Command::SUCCESS;
    }

    /**
     * @return list<DateTimeImmutable>|null null when a month is not YYYY-MM
     */
    private function months(mixed $option): ?array
    {
        $values = \is_array($option) ? $option : [];
        if ([] === $values) {
            $thisMonth = $this->clock->now()->modify('first day of this month');

            return [$thisMonth, $thisMonth->modify('-1 month')];
        }
        $months = [];
        foreach ($values as $value) {
            $month = \is_string($value) && 1 === preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D', $value)
                ? DateTimeImmutable::createFromFormat('!Y-m', $value)
                : false;
            if (false === $month) {
                return null;
            }
            $months[] = $month;
        }

        return $months;
    }
}
