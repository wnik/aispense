import type { SagaIterator } from 'redux-saga';
import { call, put, select, takeEvery, takeLatest, takeLeading } from 'typed-redux-saga';
import {
    deleteDocument,
    fetchCurrencies,
    fetchDocument,
    fetchDocuments,
    fetchSummary,
    patchDocument,
    putDetails,
    putLines,
} from '@/features/documents/api';
import type { DocumentDto, DocumentPageDto, SummaryDto } from '@/features/documents/types';
import { fieldErrorsOf, toApiFailure, type ApiFailure } from '@/shared/api/apiFailure';
import { callAbortable } from '@/shared/api/callAbortable';
import { failureMessage } from '@/shared/api/failureMessage';
import {
    currenciesLoaded,
    deleteConfirmed,
    deleted,
    deleteFailed,
    detailFailed,
    detailLoaded,
    detailOpened,
    detailsSubmitted,
    documentsChanged,
    documentSaved,
    extrasSubmitted,
    kindChangeRequested,
    linesSubmitted,
    listFailed,
    listLoaded,
    listRequested,
    moreFailed,
    moreLoaded,
    moreRequested,
    saveFailed,
    saveRejected,
    summaryLoaded,
} from './actions';
import { selectCurrencies, selectDetail, selectList } from './selectors';

const LIST_FAILED = "We couldn't load your documents.";
const DOCUMENT_GONE = 'This document no longer exists. It may have been deleted.';
const CURRENCY_MISSING = 'Save the total amount and currency first, then add items.';
const DOCUMENT_CURRENCY_MISSING = 'document_currency_missing';

/** The first page and the draft count, in parallel; cancelling the saga aborts both. */
function fetchFirstPage(
    draftsOnly: boolean,
): (signal: AbortSignal) => Promise<[DocumentPageDto, SummaryDto]> {
    return (signal) =>
        Promise.all([fetchDocuments({ draftsOnly, cursor: null }, signal), fetchSummary(signal)]);
}

function* loadList({ payload }: ReturnType<typeof listRequested>): SagaIterator {
    try {
        const [page, summary] = yield* callAbortable(fetchFirstPage(payload.draftsOnly));
        yield* put(listLoaded(page));
        yield* put(summaryLoaded(summary));
    } catch (error) {
        yield* put(listFailed(`${LIST_FAILED} ${failureMessage(toApiFailure(error))}`));
    }
}

function* loadMore(): SagaIterator {
    const { draftsOnly, nextCursor } = yield* select(selectList);
    if (nextCursor === null) {
        return;
    }
    try {
        const page = yield* callAbortable((signal) =>
            fetchDocuments({ draftsOnly, cursor: nextCursor }, signal),
        );
        yield* put(moreLoaded(page));
    } catch (error) {
        yield* put(moreFailed(`${LIST_FAILED} ${failureMessage(toApiFailure(error))}`));
    }
}

/**
 * Reloads the first page and the count when the list is shown. The answer is dropped when the
 * user changed the filter meanwhile (that load is its own, newer request), so a stale page never
 * replaces the filtered list.
 */
function* refresh(): SagaIterator {
    const { status, draftsOnly } = yield* select(selectList);
    if (status !== 'succeeded') {
        return;
    }
    try {
        const [page, summary] = yield* callAbortable(fetchFirstPage(draftsOnly));
        const current = yield* select(selectList);
        if (current.status === 'succeeded' && current.draftsOnly === draftsOnly) {
            yield* put(listLoaded(page));
        }
        yield* put(summaryLoaded(summary));
    } catch (error) {
        yield* put(listFailed(`${LIST_FAILED} ${failureMessage(toApiFailure(error))}`));
    }
}

function* loadCurrenciesOnce(): SagaIterator {
    if ((yield* select(selectCurrencies)).length > 0) {
        return;
    }
    try {
        yield* put(currenciesLoaded(yield* callAbortable(fetchCurrencies)));
    } catch {
        // The currency list offers the default; the server still checks any code typed.
    }
}

function* documentGone(): SagaIterator {
    yield* put(detailFailed(DOCUMENT_GONE));
    yield* put(documentsChanged());
}

function* loadDetail({ payload: id }: ReturnType<typeof detailOpened>): SagaIterator {
    yield* call(loadCurrenciesOnce);
    try {
        yield* put(detailLoaded(yield* callAbortable((signal) => fetchDocument(id, signal))));
    } catch (error) {
        const failure = toApiFailure(error);
        if (failure.kind === 'notFound') {
            yield* call(documentGone);
        } else {
            yield* put(detailFailed(failureMessage(failure)));
        }
    }
}

function* reportSaveFailure(failure: ApiFailure): SagaIterator {
    if (failure.kind === 'validation') {
        yield* put(saveRejected(fieldErrorsOf(failure)));
    } else if (failure.kind === 'notFound') {
        yield* put(saveFailed(DOCUMENT_GONE));
        yield* call(documentGone);
    } else if (failure.reason === DOCUMENT_CURRENCY_MISSING) {
        yield* put(saveFailed(CURRENCY_MISSING));
    } else {
        yield* put(saveFailed(failureMessage(failure)));
    }
}

type SavedSection =
    | ReturnType<typeof detailsSubmitted>
    | ReturnType<typeof extrasSubmitted>
    | ReturnType<typeof linesSubmitted>
    | ReturnType<typeof kindChangeRequested>;

function sendSection(id: string, action: SavedSection): Promise<DocumentDto> {
    if (detailsSubmitted.match(action)) {
        return putDetails(id, action.payload);
    }
    if (linesSubmitted.match(action)) {
        return putLines(id, action.payload);
    }
    return patchDocument(
        id,
        kindChangeRequested.match(action) ? { kind: action.payload } : action.payload,
    );
}

function* save(action: SavedSection): SagaIterator {
    const { id } = yield* select(selectDetail);
    if (id === null) {
        return;
    }
    try {
        yield* put(documentSaved(yield* call(sendSection, id, action)));
        yield* put(documentsChanged());
    } catch (error) {
        yield* call(reportSaveFailure, toApiFailure(error));
    }
}

function* remove(): SagaIterator {
    const { document } = yield* select(selectDetail);
    if (document === null) {
        return;
    }
    try {
        yield* call(deleteDocument, document.id);
    } catch (error) {
        const failure = toApiFailure(error);
        if (failure.kind !== 'notFound') {
            yield* put(deleteFailed(failureMessage(failure)));
            return;
        }
    }
    // 204, or 404 because it was already deleted elsewhere: either way it is gone.
    yield* put(deleted(document));
    yield* put(documentsChanged());
}

/** Root saga of the module, started by the app's root saga. */
export function* documentsSaga(): SagaIterator {
    // takeLatest: a new filter or visit cancels (aborts) the request of the previous one.
    yield* takeLatest(listRequested.type, loadList);
    // takeLeading: repeated "Load more" presses fetch the next page once.
    yield* takeLeading(moreRequested.type, loadMore);
    // takeLatest: a burst of changes (finished uploads, saves) ends in one reload.
    yield* takeLatest(documentsChanged.type, refresh);
    yield* takeLatest(detailOpened.type, loadDetail);
    // takeLeading: a second submit while saving sends no second request.
    yield* takeLeading([detailsSubmitted.type, extrasSubmitted.type, linesSubmitted.type], save);
    // takeEvery: each kind choice is its own change.
    yield* takeEvery(kindChangeRequested.type, save);
    yield* takeLeading(deleteConfirmed.type, remove);
}
