<?php

declare(strict_types=1);

// Prepares the integration test run against the real stack: an empty test database (mysql-test)
// built by running every migration, as production does, and throwaway JWT keys, never the real
// ones in config/jwt/.

use App\Kernel;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Filesystem\Filesystem;

require dirname(__DIR__).'/vendor/autoload.php';

// Tests also boot dev and prod kernels (OpenAPI docs present and absent). Their own fresh cache
// keeps them away from the running dev server's var/cache/dev and from a stale prod container.
$cache = dirname(__DIR__).'/var/cache/tests';
(new Filesystem())->remove($cache);
$_SERVER['APP_CACHE_DIR'] = $_ENV['APP_CACHE_DIR'] = $cache;

$keys = dirname(__DIR__).'/var/test/jwt';
foreach (['JWT_SECRET_KEY' => $keys.'/private.pem', 'JWT_PUBLIC_KEY' => $keys.'/public.pem'] as $name => $path) {
    $_SERVER[$name] = $_ENV[$name] = $path;
}

$application = new Application(new Kernel('test', true));
$application->setAutoExit(false);

foreach ([
    ['command' => 'lexik:jwt:generate-keypair', '--skip-if-exists' => true],
    ['command' => 'doctrine:schema:drop', '--force' => true, '--full-database' => true],
    ['command' => 'doctrine:migrations:migrate', '--no-interaction' => true],
] as $command) {
    $output = new BufferedOutput();
    if (0 !== $application->run(new ArrayInput($command), $output)) {
        fwrite(\STDERR, $output->fetch());
        exit(1);
    }
}
