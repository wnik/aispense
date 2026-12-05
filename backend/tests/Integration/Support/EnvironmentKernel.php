<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use App\Kernel;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\RouterInterface;

/**
 * The real application booted in another environment (dev, prod) than the test suite's, to
 * prove what exists only in dev. Requests go through the full HTTP kernel over HTTPS.
 */
final class EnvironmentKernel
{
    /**
     * @param array<string, string> $cookies
     */
    public static function request(string $environment, string $method, string $path, array $cookies = []): Response
    {
        $kernel = new Kernel($environment, 'dev' === $environment);
        try {
            $request = Request::create($path, $method, cookies: $cookies, server: ['HTTPS' => 'on']);
            $response = $kernel->handle($request);
            $kernel->terminate($request, $response);

            return $response;
        } finally {
            $kernel->shutdown();
        }
    }

    /**
     * @return list<string> the route names of the environment's router
     */
    public static function routeNames(string $environment): array
    {
        $kernel = new Kernel($environment, 'dev' === $environment);
        try {
            $kernel->boot();
            $router = $kernel->getContainer()->get('router');
            \assert($router instanceof RouterInterface);

            return array_keys($router->getRouteCollection()->all());
        } finally {
            $kernel->shutdown();
        }
    }
}
