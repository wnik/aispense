<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Refuses state-changing API requests sent from another site (defence in depth next to the
 * SameSite=Strict session cookie): a Sec-Fetch-Site other than same-origin, or an Origin header
 * that is not the API's own origin, is 403 cross_origin_request.
 */
final class SameOriginRequestSubscriber implements EventSubscriberInterface
{
    private const array SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

    public static function getSubscribedEvents(): array
    {
        // Before the firewall (priority 8), so a forged request never reaches the application.
        return [KernelEvents::REQUEST => ['onKernelRequest', 16]];
    }

    public function onKernelRequest(RequestEvent $event): void
    {
        $request = $event->getRequest();
        if (!$event->isMainRequest()
            || !str_starts_with($request->getPathInfo(), '/api/')
            || \in_array($request->getMethod(), self::SAFE_METHODS, true)) {
            return;
        }

        $fetchSite = $request->headers->get('Sec-Fetch-Site');
        $origin = $request->headers->get('Origin');
        $crossSite = (null !== $fetchSite && 'same-origin' !== $fetchSite)
            || (null !== $origin && $origin !== $request->getSchemeAndHttpHost());
        if ($crossSite) {
            throw new ApiProblem(403, 'cross_origin_request', 'Cross-origin requests are not allowed.');
        }
    }
}
