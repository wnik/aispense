import { isAxiosError } from 'axios';

/**
 * Why an API call failed: `unauthorized` (401), `unreachable` (no response: offline, blocked,
 * timed out) or `server` (any other status, or an unexpected error).
 */
export type ApiFailureKind = 'unauthorized' | 'unreachable' | 'server';

export interface ApiFailure {
    kind: ApiFailureKind;
    /** The `message` of the JSON error body, when the server sent one. */
    serverMessage: string | null;
}

function messageOf(data: unknown): string | null {
    if (typeof data !== 'object' || data === null || !('message' in data)) {
        return null;
    }
    return typeof data.message === 'string' ? data.message : null;
}

/** The single owner of HTTP failure classification: every saga maps its errors through it. */
export function toApiFailure(error: unknown): ApiFailure {
    if (!isAxiosError(error)) {
        return { kind: 'server', serverMessage: null };
    }
    if (error.response === undefined) {
        return { kind: 'unreachable', serverMessage: null };
    }
    const serverMessage = messageOf(error.response.data);
    return error.response.status === 401
        ? { kind: 'unauthorized', serverMessage }
        : { kind: 'server', serverMessage };
}
