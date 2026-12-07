import { createReducer, type ActionReducerMapBuilder } from '@reduxjs/toolkit';
import type {
    DocumentDto,
    DocumentPageDto,
    DocumentsState,
    DocumentSummaryDto,
    EditorSection,
    SectionState,
} from '@/features/documents/types';
import { sessionEnded } from '@/features/users';
import {
    currenciesLoaded,
    deleteCancelled,
    deleteConfirmed,
    deleted,
    deleteFailed,
    deleteRequested,
    detailFailed,
    detailLoaded,
    detailOpened,
    detailsSubmitted,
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

const idleSection: SectionState = { status: 'idle', fieldErrors: {}, error: null };

const idleEditor: DocumentsState['editor'] = {
    details: idleSection,
    extras: idleSection,
    lines: idleSection,
    kind: idleSection,
};

const idleDeletion: DocumentsState['deletion'] = {
    isConfirming: false,
    status: 'idle',
    error: null,
    deletedId: null,
    deletedName: null,
};

const initialState: DocumentsState = {
    list: {
        status: 'idle',
        draftsOnly: false,
        ids: [],
        byId: {},
        nextCursor: null,
        moreStatus: 'idle',
        error: null,
        refreshError: null,
    },
    summary: null,
    detail: { id: null, status: 'idle', document: null, error: null, requestedKind: null },
    editor: idleEditor,
    deletion: idleDeletion,
    currencies: [],
};

type ListState = DocumentsState['list'];

/** The list with the entries of a page appended (an entry already shown is replaced in place). */
function withPage(list: ListState, page: DocumentPageDto): ListState {
    const byId = { ...list.byId };
    const ids = [...list.ids];
    for (const entry of page.items) {
        if (!(entry.id in byId)) {
            ids.push(entry.id);
        }
        byId[entry.id] = entry;
    }
    return { ...list, ids, byId, nextCursor: page.nextCursor };
}

/** The list without one entry. */
function without(list: ListState, removedId: string): ListState {
    return {
        ...list,
        ids: list.ids.filter((id) => id !== removedId),
        byId: Object.fromEntries(Object.entries(list.byId).filter(([id]) => id !== removedId)),
    };
}

/** The list entry of a saved document: the summary fields of its detail representation. */
function toSummary(document: DocumentDto): DocumentSummaryDto {
    const { vendor } = document;
    return {
        id: document.id,
        status: document.status,
        kind: document.kind,
        uploadedAt: document.uploadedAt,
        fileName: document.fileName,
        contentType: document.contentType,
        expenseDate: document.expenseDate,
        amount: document.amount,
        currency: document.currency,
        vendor: vendor === null ? null : { id: vendor.id, name: vendor.name },
        category: document.category,
    };
}

/** Whether an answer about document `id` concerns the document page shown now. */
function isOpen(state: DocumentsState, id: string): boolean {
    return state.detail.id === id;
}

function startSave(section: EditorSection) {
    return (state: DocumentsState, { payload }: { payload: { id: string } }): void => {
        if (isOpen(state, payload.id)) {
            state.editor[section] = { ...idleSection, status: 'loading' };
        }
    };
}

/** A save of the open document was refused: the section shows why; a chosen kind is dropped. */
function endSave(
    state: DocumentsState,
    section: EditorSection,
    failure: Partial<SectionState>,
): void {
    state.editor[section] = { ...idleSection, status: 'failed', ...failure };
    if (section === 'kind') {
        state.detail.requestedKind = null;
    }
}

type Builder = ActionReducerMapBuilder<DocumentsState>;

function addListCases(builder: Builder): void {
    builder
        .addCase(listRequested, (state, { payload }) => {
            state.list = {
                ...initialState.list,
                status: 'loading',
                draftsOnly: payload.draftsOnly,
            };
        })
        .addCase(listLoaded, (state, { payload }) => {
            const emptied = { ...state.list, status: 'succeeded' as const, ids: [], byId: {} };
            state.list = { ...withPage(emptied, payload), error: null, refreshError: null };
        })
        .addCase(listFailed, (state, { payload }) => {
            state.list.status = 'failed';
            state.list.error = payload;
        })
        .addCase(refreshFailed, (state, { payload }) => {
            state.list.refreshError = payload;
        })
        .addCase(moreRequested, (state) => {
            state.list.moreStatus = 'loading';
        })
        .addCase(moreLoaded, (state, { payload }) => {
            state.list = { ...withPage(state.list, payload), moreStatus: 'succeeded' };
        })
        .addCase(moreFailed, (state, { payload }) => {
            state.list.moreStatus = 'failed';
            state.list.error = payload;
        })
        .addCase(summaryLoaded, (state, { payload }) => {
            state.summary = { draftCount: payload.draftCount, capped: payload.draftCountCapped };
        });
}

function addDetailCases(builder: Builder): void {
    builder
        .addCase(detailOpened, (state, { payload }) => {
            state.detail = { ...initialState.detail, id: payload, status: 'loading' };
            state.editor = idleEditor;
            state.deletion = idleDeletion;
        })
        .addCase(detailLoaded, (state, { payload }) => {
            state.detail = {
                ...initialState.detail,
                id: payload.id,
                status: 'succeeded',
                document: payload,
            };
        })
        .addCase(detailFailed, (state, { payload }) => {
            state.detail.status = 'failed';
            state.detail.error = payload;
        })
        .addCase(currenciesLoaded, (state, { payload }) => {
            state.currencies = payload;
        })
        .addCase(detailsSubmitted, startSave('details'))
        .addCase(extrasSubmitted, startSave('extras'))
        .addCase(linesSubmitted, startSave('lines'))
        .addCase(kindChangeRequested, (state, action) => {
            startSave('kind')(state, action);
            if (isOpen(state, action.payload.id)) {
                state.detail.requestedKind = action.payload.input;
            }
        });
}

/** Answers to saves; one about a document no longer open only updates its list entry. */
function addSaveOutcomeCases(builder: Builder): void {
    builder
        .addCase(documentSaved, (state, { payload: { id, section, result } }) => {
            if (id in state.list.byId) {
                state.list.byId[id] = toSummary(result);
            }
            if (!isOpen(state, id)) {
                return;
            }
            state.detail.document = result;
            state.editor[section] = { ...idleSection, status: 'succeeded' };
            if (result.kind === state.detail.requestedKind) {
                state.detail.requestedKind = null;
            }
        })
        .addCase(saveRejected, (state, { payload: { id, section, result } }) => {
            if (isOpen(state, id)) {
                endSave(state, section, { fieldErrors: result });
            }
        })
        .addCase(saveFailed, (state, { payload: { id, section, result } }) => {
            if (isOpen(state, id)) {
                endSave(state, section, { error: result });
            }
        });
}

function addDeletionCases(builder: Builder): void {
    builder
        .addCase(deleteRequested, (state) => {
            state.deletion = { ...idleDeletion, isConfirming: true };
        })
        .addCase(deleteCancelled, (state) => {
            state.deletion = idleDeletion;
        })
        .addCase(deleteConfirmed, (state) => {
            state.deletion = { ...state.deletion, status: 'loading', error: null };
        })
        .addCase(deleted, (state, { payload }) => {
            state.list = without(state.list, payload.id);
            if (!isOpen(state, payload.id)) {
                return;
            }
            state.deletion = {
                ...idleDeletion,
                status: 'succeeded',
                deletedId: payload.id,
                deletedName: payload.fileName,
            };
            state.detail = initialState.detail;
        })
        .addCase(deleteFailed, (state, { payload }) => {
            state.deletion = { ...state.deletion, status: 'failed', error: payload };
        });
}

const documentsReducer = createReducer<DocumentsState>(initialState, (builder) => {
    addListCases(builder);
    addDetailCases(builder);
    addSaveOutcomeCases(builder);
    addDeletionCases(builder);
    builder.addCase(sessionEnded, () => initialState);
});

export default documentsReducer;
