<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Http\RateLimit;

use App\Shared\Infrastructure\Http\ApiProblem;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * The rate limits of the expensive Document endpoints, per user and, for uploads, per client IP.
 * The limiter state lives in the shared database cache, so every replica counts together.
 */
final readonly class DocumentRateLimits
{
    public function __construct(
        private RateLimiterFactoryInterface $documentUploadUserLimiter,
        private RateLimiterFactoryInterface $documentUploadIpLimiter,
        private RateLimiterFactoryInterface $documentFileUserLimiter,
        private RateLimiterFactoryInterface $catalogCreateUserLimiter,
    ) {
    }

    public function upload(int $ownerId, Request $request): void
    {
        self::consume($this->documentUploadUserLimiter, 'user-'.$ownerId);
        self::consume($this->documentUploadIpLimiter, 'ip-'.($request->getClientIp() ?? 'unknown'));
    }

    public function fileDownload(int $ownerId): void
    {
        self::consume($this->documentFileUserLimiter, 'user-'.$ownerId);
    }

    public function catalogCreate(int $ownerId): void
    {
        self::consume($this->catalogCreateUserLimiter, 'user-'.$ownerId);
    }

    private static function consume(RateLimiterFactoryInterface $factory, string $key): void
    {
        $limit = $factory->create($key)->consume();
        if ($limit->isAccepted()) {
            return;
        }
        $retryAfter = max(1, $limit->getRetryAfter()->getTimestamp() - time());

        throw new ApiProblem(Response::HTTP_TOO_MANY_REQUESTS, 'rate_limited', 'Too many requests. Try again later.', [], ['Retry-After' => (string) $retryAfter]);
    }
}
