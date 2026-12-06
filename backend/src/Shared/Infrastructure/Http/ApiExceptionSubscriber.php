<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Http;

use App\Shared\Domain\DomainRejection;
use App\Shared\Domain\RejectionKind;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Turns every exception under /api into the API error shape {"code": <status>, "message": "..."},
 * the same shape the JWT firewall uses for 401, with "reason" and "violations" for refusals of
 * the domain or of an adapter. Server errors never expose internals.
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

        $event->setResponse($this->response($event));
    }

    private function response(ExceptionEvent $event): JsonResponse
    {
        $exception = $event->getThrowable();
        if ($exception instanceof DomainRejection) {
            $status = self::statusOf($exception->kind);

            return $this->json(new ApiError($status, $exception->getMessage(), $exception->reason, $exception->violations));
        }
        if ($exception instanceof ApiProblem) {
            $error = new ApiError($exception->getStatusCode(), $exception->getMessage(), $exception->reason, $exception->violations);

            return $this->json($error, $exception->getHeaders());
        }
        if ($exception instanceof HttpExceptionInterface) {
            return $this->json(self::statusError($exception->getStatusCode()), $exception->getHeaders());
        }

        $this->logger->error('Unhandled exception in API request.', [
            'exception_class' => $exception::class,
            'path' => $event->getRequest()->getPathInfo(),
        ]);

        return $this->json(self::statusError(Response::HTTP_INTERNAL_SERVER_ERROR));
    }

    private static function statusOf(RejectionKind $kind): int
    {
        return match ($kind) {
            RejectionKind::Invalid => Response::HTTP_UNPROCESSABLE_ENTITY,
            RejectionKind::NotFound => Response::HTTP_NOT_FOUND,
            RejectionKind::Conflict => Response::HTTP_CONFLICT,
            RejectionKind::TooLarge => Response::HTTP_REQUEST_ENTITY_TOO_LARGE,
            RejectionKind::UnsupportedType => Response::HTTP_UNSUPPORTED_MEDIA_TYPE,
        };
    }

    private static function statusError(int $status): ApiError
    {
        $statusTexts = Response::$statusTexts;

        return new ApiError($status, $statusTexts[$status] ?? 'Error');
    }

    /**
     * @param array<array-key, mixed> $headers
     */
    private function json(ApiError $error, array $headers = []): JsonResponse
    {
        return new JsonResponse($error->toArray(), $error->code, $headers);
    }
}
