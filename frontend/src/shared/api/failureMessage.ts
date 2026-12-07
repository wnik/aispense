import type { ApiFailure } from './apiFailure';

export const UNREACHABLE_MESSAGE = 'Cannot reach the server. Check your connection and try again.';
export const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Please try again.';
export const RATE_LIMITED_MESSAGE = 'Too many requests. Wait a moment and try again.';

/**
 * The text shown for a failed request that has no more specific message: the network, the rate
 * limit, or a generic one. The server's status text is never shown.
 */
export function failureMessage(failure: ApiFailure): string {
    if (failure.kind === 'unreachable') {
        return UNREACHABLE_MESSAGE;
    }
    return failure.kind === 'rateLimited' ? RATE_LIMITED_MESSAGE : SERVER_ERROR_MESSAGE;
}
