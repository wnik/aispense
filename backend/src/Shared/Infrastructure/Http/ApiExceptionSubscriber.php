<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Turns every exception under /api into the API error shape {"code": <status>, "message": "..."},
 * the same shape the JWT firewall uses for 401. Server errors never expose internals.
 */
final readonly class ApiExceptionSubscriber implements EventSubscriberInterface
{
    private const string API_PREFIX = '/api';

    public function __construct(private LoggerInterface $logger)
    {
    }

    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::EXCEPTION => 'onKernelException'];
    }

    public function onKernelException(ExceptionEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), self::API_PREFIX)) {
            return;
        }

        $exception = $event->getThrowable();
        if (!$exception instanceof HttpExceptionInterface) {
            $this->logger->error('Unhandled exception in API request.', [
                'exception_class' => $exception::class,
                'path' => $event->getRequest()->getPathInfo(),
            ]);
            $event->setResponse($this->error(Response::HTTP_INTERNAL_SERVER_ERROR));

            return;
        }

        $status = $exception->getStatusCode();
        $event->setResponse($this->error($status, $exception->getHeaders()));
    }

    /**
     * @param array<array-key, mixed> $headers
     */
    private function error(int $status, array $headers = []): JsonResponse
    {
        $statusTexts = Response::$statusTexts;
        $message = $statusTexts[$status] ?? 'Error';

        return new JsonResponse(['code' => $status, 'message' => $message], $status, $headers);
    }
}
