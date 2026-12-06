<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * API responses carry one user's data: no shared cache may keep them. A controller that sets its
 * own Cache-Control (for example the currency list) keeps it.
 */
final class ApiCacheControlSubscriber implements EventSubscriberInterface
{
    public const string HEADER = 'X-App-Cache-Control';

    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::RESPONSE => ['onKernelResponse', -1024]];
    }

    public function onKernelResponse(ResponseEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), '/api/')) {
            return;
        }

        $headers = $event->getResponse()->headers;
        $own = $headers->get(self::HEADER);
        $headers->remove(self::HEADER);
        $headers->set('Cache-Control', $own ?? 'private, no-store');
    }
}
