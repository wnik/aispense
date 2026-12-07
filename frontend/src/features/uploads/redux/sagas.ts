import { buffers, channel, eventChannel } from 'redux-saga';
import type { SagaIterator, Channel, EventChannel } from 'redux-saga';
import {
    call,
    cancel,
    delay,
    fork,
    put,
    select,
    take,
    takeEvery,
    throttle,
} from 'typed-redux-saga';
import { documentsChanged } from '@/features/documents';
import {
    checkFile,
    forgetAllFiles,
    forgetFile,
    registeredFile,
    uploadDocument,
    type UploadRequest,
} from '@/features/uploads/api';
import {
    DOCUMENTS_REFRESH_THROTTLE_MS,
    RETRY_AFTER_CAP_MS,
    RETRY_DELAYS_MS,
    RETRY_JITTER,
    UPLOAD_CONCURRENCY,
    UPLOAD_MAX_ATTEMPTS,
    type UploadItem,
    type UploadRejectReason,
} from '@/features/uploads/types';
import { sessionEnded } from '@/features/users';
import { isRetryable, toApiFailure, type ApiFailure } from '@/shared/api/apiFailure';
import {
    filesSelected,
    uploadFailed,
    uploadProgressed,
    uploadRejected,
    uploadRetryRequested,
    uploadsAdded,
    uploadStarted,
    uploadSucceeded,
} from './actions';
import { selectBatchKind, selectUpload } from './selectors';

type TransferResult = { type: 'done' } | { type: 'error'; error: unknown };
type TransferEvent = TransferResult | { type: 'progress'; percent: number };

/** One attempt as a stream of progress events and its result; closing it aborts the request. */
function transferEvents(request: UploadRequest): EventChannel<TransferEvent> {
    return eventChannel<TransferEvent>((emit) => {
        const controller = new AbortController();
        const onProgress = (percent: number): void => {
            emit({ type: 'progress', percent });
        };
        uploadDocument(request, { signal: controller.signal, onProgress }).then(
            () => {
                emit({ type: 'done' });
            },
            (error: unknown) => {
                emit({ type: 'error', error });
            },
        );
        return () => {
            controller.abort();
        };
    }, buffers.expanding<TransferEvent>());
}

function* transferOnce(item: UploadItem, file: File): SagaIterator<TransferResult> {
    const events = yield* call(transferEvents, { file, kind: item.kind, key: item.id });
    try {
        for (;;) {
            const event = yield* take(events);
            if (event.type !== 'progress') {
                return event;
            }
            yield* put(uploadProgressed({ id: item.id, percent: event.percent }));
        }
    } finally {
        // Also runs when the saga is cancelled (sign-out): the request is aborted.
        events.close();
    }
}

function randomShare(): number {
    const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
    return value / 2 ** 32;
}

/** The server's Retry-After (capped), else a growing delay with jitter. */
function retryDelayMs(attempt: number, failure: ApiFailure): number {
    if (failure.retryAfterMs !== null) {
        return Math.min(failure.retryAfterMs, RETRY_AFTER_CAP_MS);
    }
    const base = RETRY_DELAYS_MS[attempt - 1] ?? RETRY_AFTER_CAP_MS;
    return Math.round(base * (1 + randomShare() * RETRY_JITTER));
}

function rejectReason(failure: ApiFailure): UploadRejectReason {
    if (failure.kind === 'tooLarge') {
        return 'too_large';
    }
    return failure.kind === 'unsupportedType' ? 'unsupported_type' : 'invalid';
}

/** Records a failed attempt; returns the wait before the next attempt, or null to stop. */
function* settleFailure(
    id: string,
    attempt: number,
    failure: ApiFailure,
): SagaIterator<number | null> {
    if (failure.kind === 'unauthorized') {
        // The client reports the expired session; ending it cancels every upload.
        return null;
    }
    if (!isRetryable(failure)) {
        yield* call(forgetFile, id);
        yield* put(uploadRejected({ id, reason: rejectReason(failure) }));
        return null;
    }
    if (attempt >= UPLOAD_MAX_ATTEMPTS) {
        const exhausted =
            failure.kind === 'rateLimited' ? 'rate_limited_exhausted' : 'retries_exhausted';
        yield* put(uploadFailed({ id, reason: exhausted }));
        return null;
    }
    return retryDelayMs(attempt, failure);
}

/** Sends one file, retrying transient failures with the same Idempotency-Key (FR-9, FR-12). */
function* transferWithRetry(id: string): SagaIterator {
    const item = yield* select(selectUpload, id);
    const file = yield* call(registeredFile, id);
    if (item === undefined || file === undefined) {
        return;
    }
    for (let attempt = 1; attempt <= UPLOAD_MAX_ATTEMPTS; attempt += 1) {
        yield* put(uploadStarted({ id, attempt }));
        const result = yield* call(transferOnce, item, file);
        if (result.type === 'done') {
            yield* call(forgetFile, id);
            yield* put(uploadSucceeded(id));
            return;
        }
        const wait = yield* call(settleFailure, id, attempt, toApiFailure(result.error));
        if (wait === null) {
            return;
        }
        yield* delay(wait);
    }
}

/** One of UPLOAD_CONCURRENCY workers: sends the queued files one after another. */
function* worker(queue: Channel<string>): SagaIterator {
    for (;;) {
        const id = yield* take(queue);
        yield* call(transferWithRetry, id);
    }
}

/** Adds the selection, refuses what fails the pre-check, queues the rest (FR-3, FR-6). */
function* addFiles(
    queue: Channel<string>,
    { payload }: ReturnType<typeof filesSelected>,
): SagaIterator {
    const kind = yield* select(selectBatchKind);
    const items = payload.map((selected): UploadItem => ({
        ...selected,
        kind,
        state: 'waiting',
        percent: 0,
        attempt: 0,
        reason: null,
    }));
    yield* put(uploadsAdded(items));
    for (const { id } of items) {
        const file = yield* call(registeredFile, id);
        const reason = file === undefined ? 'invalid' : yield* call(checkFile, file);
        if (reason === null) {
            yield* put(queue, id);
        } else {
            yield* call(forgetFile, id);
            yield* put(uploadRejected({ id, reason }));
        }
    }
}

function* requeue(
    queue: Channel<string>,
    { payload: id }: ReturnType<typeof uploadRetryRequested>,
): SagaIterator {
    yield* put(queue, id);
}

/** Everything of one signed-in session: the queue, the workers and the watchers. */
function* runSession(): SagaIterator {
    const queue = channel<string>(buffers.expanding<string>());
    for (let index = 0; index < UPLOAD_CONCURRENCY; index += 1) {
        yield* fork(worker, queue);
    }
    yield* takeEvery(filesSelected.type, addFiles, queue);
    yield* takeEvery(uploadRetryRequested.type, requeue, queue);
}

function* refreshDocuments(): SagaIterator {
    yield* put(documentsChanged());
}

/** Root saga of the module, started by the app's root saga. */
export function* uploadsSaga(): SagaIterator {
    // throttle: one list and count refresh per 2 s while files finish, not one per file (FR-21).
    yield* throttle(DOCUMENTS_REFRESH_THROTTLE_MS, uploadSucceeded.type, refreshDocuments);
    for (;;) {
        const session = yield* fork(runSession);
        yield* take(sessionEnded.type);
        // Nothing is sent after sign-out or under another session (FR-30).
        yield* cancel(session);
        yield* call(forgetAllFiles);
    }
}
