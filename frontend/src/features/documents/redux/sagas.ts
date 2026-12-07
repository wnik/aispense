import { isAnyOf } from '@reduxjs/toolkit';
import type { SagaIterator } from 'redux-saga';
import {
    actionChannel,
    call,
    fork,
    put,
    select,
    take,
    takeLatest,
    takeLeading,
} from 'typed-redux-saga';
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
import type {
    DocumentDto,
    DocumentPageDto,
    EditorSection,
    SummaryDto,
} from '@/features/documents/types';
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
    refreshFailed,
    saveFailed,
    saveRejected,
    summaryLoaded,
} from './actions';
import { selectCurrencies, selectDetail, selectList } from './selectors';

const LIST_FAILED = "We couldn't load your documents.";
const REFRESH_FAILED = "We couldn't update the list; it may be out of date.";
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

/** Whether the list shown is still the loaded one with this filter. */
function* isStillShown(draftsOnly: boolean): SagaIterator<boolean> {
    const current = yield* select(selectList);
    return current.status === 'succeeded' && current.draftsOnly === draftsOnly;
}

/**
 * Reloads the first page and the count when the list is shown. The answer is dropped when the
 * user changed the filter meanwhile (that load is its own, newer request), so a stale page never
 * replaces the filtered list. A failure keeps the shown entries and only adds a note.
 */
function* refresh(): SagaIterator {
    const { status, draftsOnly } = yield* select(selectList);
    if (status !== 'succeeded') {
        return;
    }
    try {
        const [page, summary] = yield* callAbortable(fetchFirstPage(draftsOnly));
        if (yield* call(isStillShown, draftsOnly)) {
            yield* put(listLoaded(page));
        }
        yield* put(summaryLoaded(summary));
    } catch (error) {
        if (yield* call(isStillShown, draftsOnly)) {
            yield* put(refreshFailed(`${REFRESH_FAILED} ${failureMessage(toApiFailure(error))}`));
        }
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

/** A change of one section of a document; each names the document it was made on. */
type Change =
    | ReturnType<typeof detailsSubmitted>
    | ReturnType<typeof extrasSubmitted>
    | ReturnType<typeof linesSubmitted>
    | ReturnType<typeof kindChangeRequested>;

const isChange = isAnyOf(detailsSubmitted, extrasSubmitted, linesSubmitted, kindChangeRequested);

function sectionOf(change: Change): EditorSection {
    if (detailsSubmitted.match(change)) {
        return 'details';
    }
    if (extrasSubmitted.match(change)) {
        return 'extras';
    }
    return linesSubmitted.match(change) ? 'lines' : 'kind';
}

function sendChange(change: Change): Promise<DocumentDto> {
    const { id } = change.payload;
    if (detailsSubmitted.match(change)) {
        return putDetails(id, change.payload.input);
    }
    if (linesSubmitted.match(change)) {
        return putLines(id, change.payload.input);
    }
    return patchDocument(
        id,
        kindChangeRequested.match(change) ? { kind: change.payload.input } : change.payload.input,
    );
}

/** The message for a refused save; a document deleted meanwhile also leaves its open page. */
function* failureText(id: string, failure: ApiFailure): SagaIterator<string> {
    if (failure.kind === 'notFound') {
        const open = yield* select(selectDetail);
        if (open.id === id) {
            yield* call(documentGone);
        } else {
            yield* put(documentsChanged());
        }
        return DOCUMENT_GONE;
    }
    return failure.reason === DOCUMENT_CURRENCY_MISSING
        ? CURRENCY_MISSING
        : failureMessage(failure);
}

function* save(change: Change): SagaIterator {
    const outcome = { id: change.payload.id, section: sectionOf(change) };
    try {
        const result = yield* call(sendChange, change);
        yield* put(documentSaved({ ...outcome, result }));
        yield* put(documentsChanged());
    } catch (error) {
        const failure = toApiFailure(error);
        if (failure.kind === 'validation') {
            yield* put(saveRejected({ ...outcome, result: fieldErrorsOf(failure) }));
        } else {
            yield* put(
                saveFailed({ ...outcome, result: yield* call(failureText, outcome.id, failure) }),
            );
        }
    }
}

/**
 * Every change of a document, one at a time in the order the user made them: an answer can
 * never be overtaken by the answer to an older change, so the last change made is the one shown
 * and stored. Changes of different sections do not wait for the user, only for each other.
 */
function* saveInOrder(): SagaIterator {
    const changes = yield* actionChannel(isChange);
    for (;;) {
        yield* call(save, yield* take(changes));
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
    // actionChannel: the changes of every section and the kind, sent one at a time in order.
    yield* fork(saveInOrder);
    yield* takeLeading(deleteConfirmed.type, remove);
}
