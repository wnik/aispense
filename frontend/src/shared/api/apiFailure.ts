import { isAxiosError } from 'axios';

/**
 * Why an API call failed: `unreachable` (no response: offline, blocked, timed out), a kind per
 * meaningful status (401, 403, 404, 409, 413, 415, 422, 429), `rejected` (any other 4xx) or
 * `server` (5xx, or an unexpected error).
 */
export type ApiFailureKind =
    | 'unauthorized'
    | 'unreachable'
    | 'server'
    | 'validation'
    | 'notFound'
    | 'conflict'
    | 'tooLarge'
    | 'unsupportedType'
    | 'rateLimited'
    | 'forbidden'
    | 'rejected';

/** One invalid input field, as the API reports it (`items[3].quantity`, `buyer.taxId`). */
export interface FieldViolation {
    field: string;
    message: string;
}

export interface ApiFailure {
    kind: ApiFailureKind;
    /** The HTTP status, or null when no response arrived. */
    status: number | null;
    /** The `message` of the JSON error body, when the server sent one. */
    serverMessage: string | null;
    /** The machine-readable `reason` of the JSON error body (e.g. `document_currency_missing`). */
    reason: string | null;
    violations: FieldViolation[];
    /** The wait the server asked for with `Retry-After`, in milliseconds. */
    retryAfterMs: number | null;
}

const KIND_BY_STATUS: Readonly<Record<number, ApiFailureKind>> = {
    401: 'unauthorized',
    403: 'forbidden',
    404: 'notFound',
    409: 'conflict',
    413: 'tooLarge',
    415: 'unsupportedType',
    422: 'validation',
    429: 'rateLimited',
};

const SERVER_ERROR_FROM = 500;
const REQUEST_TIMEOUT = 408;
const MS_PER_SECOND = 1000;

/** A property of an untyped JSON value, or undefined. */
function propertyOf(data: unknown, name: string): unknown {
    return typeof data === 'object' && data !== null
        ? (Reflect.get(data, name) as unknown)
        : undefined;
}

function stringField(data: unknown, name: string): string | null {
    const value = propertyOf(data, name);
    return typeof value === 'string' ? value : null;
}

function isViolation(value: unknown): value is FieldViolation {
    return (
        typeof propertyOf(value, 'field') === 'string' &&
        typeof propertyOf(value, 'message') === 'string'
    );
}

function violationsOf(data: unknown): FieldViolation[] {
    const list = propertyOf(data, 'violations');
    return Array.isArray(list) ? list.filter(isViolation) : [];
}

function retryAfterOf(header: unknown): number | null {
    const seconds = typeof header === 'string' ? Number.parseInt(header, 10) : Number.NaN;
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * MS_PER_SECOND : null;
}

function kindOf(status: number): ApiFailureKind {
    if (status >= SERVER_ERROR_FROM) {
        return 'server';
    }
    return KIND_BY_STATUS[status] ?? 'rejected';
}

const NO_DETAILS = { serverMessage: null, reason: null, violations: [], retryAfterMs: null };

/** The single owner of HTTP failure classification: every saga maps its errors through it. */
export function toApiFailure(error: unknown): ApiFailure {
    if (!isAxiosError<unknown>(error)) {
        return { kind: 'server', status: null, ...NO_DETAILS };
    }
    if (error.response === undefined) {
        return { kind: 'unreachable', status: null, ...NO_DETAILS };
    }
    const { status, data, headers } = error.response;
    return {
        kind: kindOf(status),
        status,
        serverMessage: stringField(data, 'message'),
        reason: stringField(data, 'reason'),
        violations: violationsOf(data),
        retryAfterMs: retryAfterOf(propertyOf(headers, 'retry-after')),
    };
}

/**
 * The single owner of retry-or-report: no response (network error, timeout), 408, 429 and 5xx
 * may succeed later; every other answer is final.
 */
export function isRetryable(failure: ApiFailure): boolean {
    return (
        failure.kind === 'unreachable' ||
        failure.kind === 'rateLimited' ||
        failure.kind === 'server' ||
        failure.status === REQUEST_TIMEOUT
    );
}

/** The violations as a map from field to message (the first message of each field wins). */
export function fieldErrorsOf(failure: ApiFailure): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const { field, message } of failure.violations) {
        errors[field] ??= message;
    }
    return errors;
}
