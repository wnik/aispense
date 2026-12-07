import { CANCEL } from 'redux-saga';
import type { CallEffect } from 'redux-saga/effects';
import { call, type SagaGenerator } from 'typed-redux-saga';

type Request<T> = (signal: AbortSignal) => Promise<T>;

/** Starts the request and lets redux-saga abort it through the promise's CANCEL hook. */
function abortableRequest<T>(request: Request<T>): Promise<T> {
    const controller = new AbortController();
    return Object.assign(request(controller.signal), {
        [CANCEL]: () => {
            controller.abort();
        },
    });
}

/**
 * Calls a request function with an AbortSignal and aborts the request when the calling saga is
 * cancelled (takeLatest, debounce, race), so a stale request never completes in the background.
 * Cancellation goes through the promise's CANCEL hook, not a `finally` block: a generator that
 * yields while it is being cancelled would hand redux-saga's cancel token to its caller as a result.
 */
export function callAbortable<T>(request: Request<T>): SagaGenerator<T, CallEffect<T>> {
    return call(abortableRequest<T>, request);
}
