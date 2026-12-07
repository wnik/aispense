import type { SagaIterator } from 'redux-saga';
import { call, delay, put, takeLatest, takeLeading } from 'typed-redux-saga';
import { createVendor, searchVendors } from '@/features/vendors/api';
import { VENDOR_SEARCH_DEBOUNCE_MS } from '@/features/vendors/types';
import { fieldErrorsOf, toApiFailure } from '@/shared/api/apiFailure';
import { callAbortable } from '@/shared/api/callAbortable';
import { failureMessage } from '@/shared/api/failureMessage';
import {
    vendorCreated,
    vendorCreateFailed,
    vendorCreateRejected,
    vendorCreateRequested,
    vendorQueryChanged,
    vendorsFound,
    vendorSearchFailed,
} from './actions';

/**
 * Waits for a pause in typing, then searches. Under takeLatest a new keystroke cancels this
 * task: during the wait (debounce) or during the request, which is then aborted.
 */
function* search({ payload: query }: ReturnType<typeof vendorQueryChanged>): SagaIterator {
    yield* delay(VENDOR_SEARCH_DEBOUNCE_MS);
    try {
        const vendors = yield* callAbortable((signal) => searchVendors(query, signal));
        yield* put(vendorsFound(vendors));
    } catch (error) {
        yield* put(vendorSearchFailed(failureMessage(toApiFailure(error))));
    }
}

function* create({ payload }: ReturnType<typeof vendorCreateRequested>): SagaIterator {
    try {
        yield* put(vendorCreated(yield* call(createVendor, payload)));
    } catch (error) {
        const failure = toApiFailure(error);
        yield* put(
            failure.kind === 'validation'
                ? vendorCreateRejected(fieldErrorsOf(failure))
                : vendorCreateFailed(failureMessage(failure)),
        );
    }
}

/** Root saga of the module, started by the app's root saga. */
export function* vendorsSaga(): SagaIterator {
    // takeLatest + delay = a debounced search whose stale request is cancelled and aborted.
    yield* takeLatest(vendorQueryChanged.type, search);
    // takeLeading: a second "Add vendor" while saving sends no second request.
    yield* takeLeading(vendorCreateRequested.type, create);
}
