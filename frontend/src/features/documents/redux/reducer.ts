import { createReducer, type ActionReducerMapBuilder } from '@reduxjs/toolkit';
import type {
    DocumentDto,
    DocumentPageDto,
    DocumentsState,
    DocumentSummaryDto,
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
    saveFailed,
    saveRejected,
    summaryLoaded,
} from './actions';

const idleEditor: DocumentsState['editor'] = {
    section: null,
    status: 'idle',
    fieldErrors: {},
    error: null,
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
    },
    summary: null,
    detail: { id: null, status: 'idle', document: null, error: null },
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

function startSave(section: DocumentsState['editor']['section']) {
    return (state: DocumentsState): void => {
        state.editor = { ...idleEditor, section, status: 'loading' };
    };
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
            state.list = { ...withPage(emptied, payload), error: null };
        })
        .addCase(listFailed, (state, { payload }) => {
            state.list.status = 'failed';
            state.list.error = payload;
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
            state.detail = { id: payload, status: 'loading', document: null, error: null };
            state.editor = idleEditor;
            state.deletion = idleDeletion;
        })
        .addCase(detailLoaded, (state, { payload }) => {
            state.detail = { id: payload.id, status: 'succeeded', document: payload, error: null };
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
        .addCase(kindChangeRequested, startSave('kind'))
        .addCase(documentSaved, (state, { payload }) => {
            state.detail.document = payload;
            state.editor = { ...state.editor, status: 'succeeded' };
            if (payload.id in state.list.byId) {
                state.list.byId[payload.id] = toSummary(payload);
            }
        })
        .addCase(saveRejected, (state, { payload }) => {
            state.editor = { ...state.editor, status: 'failed', fieldErrors: payload };
        })
        .addCase(saveFailed, (state, { payload }) => {
            state.editor = { ...state.editor, status: 'failed', error: payload };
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
            state.deletion = {
                ...idleDeletion,
                status: 'succeeded',
                deletedId: payload.id,
                deletedName: payload.fileName,
            };
            state.detail = initialState.detail;
            state.list = without(state.list, payload.id);
        })
        .addCase(deleteFailed, (state, { payload }) => {
            state.deletion = { ...state.deletion, status: 'failed', error: payload };
        });
}

const documentsReducer = createReducer<DocumentsState>(initialState, (builder) => {
    addListCases(builder);
    addDetailCases(builder);
    addDeletionCases(builder);
    builder.addCase(sessionEnded, () => initialState);
});

export default documentsReducer;
