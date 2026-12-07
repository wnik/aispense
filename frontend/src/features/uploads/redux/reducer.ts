import { createEntityAdapter, createReducer } from '@reduxjs/toolkit';
import type { UploadItem, UploadsState } from '@/features/uploads/types';
import { sessionEnded } from '@/features/users';
import {
    batchKindChanged,
    finishedDismissed,
    uploadFailed,
    uploadProgressed,
    uploadRejected,
    uploadRetryRequested,
    uploadsAdded,
    uploadStarted,
    uploadSucceeded,
} from './actions';

/** Uploads by id in selection order: each update touches one entry (O(1) per file). */
export const uploadsAdapter = createEntityAdapter<UploadItem>();

const initialState: UploadsState = {
    items: uploadsAdapter.getInitialState(),
    batchKind: 'receipt',
};

const FINISHED: ReadonlySet<UploadItem['state']> = new Set(['done', 'rejected']);

const uploadsReducer = createReducer<UploadsState>(initialState, (builder) => {
    builder
        .addCase(uploadsAdded, (state, { payload }) => {
            uploadsAdapter.addMany(state.items, payload);
        })
        .addCase(uploadStarted, (state, { payload: { id, attempt } }) => {
            uploadsAdapter.updateOne(state.items, {
                id,
                changes: { state: 'uploading', attempt, percent: 0 },
            });
        })
        .addCase(uploadProgressed, (state, { payload: { id, percent } }) => {
            const item = state.items.entities[id];
            if (item !== undefined && percent > item.percent) {
                item.percent = percent;
            }
        })
        .addCase(uploadSucceeded, (state, { payload: id }) => {
            uploadsAdapter.updateOne(state.items, { id, changes: { state: 'done', percent: 100 } });
        })
        .addCase(uploadRejected, (state, { payload: { id, reason } }) => {
            uploadsAdapter.updateOne(state.items, { id, changes: { state: 'rejected', reason } });
        })
        .addCase(uploadFailed, (state, { payload: { id, reason } }) => {
            uploadsAdapter.updateOne(state.items, { id, changes: { state: 'failed', reason } });
        })
        .addCase(uploadRetryRequested, (state, { payload: id }) => {
            uploadsAdapter.updateOne(state.items, {
                id,
                changes: { state: 'waiting', percent: 0, reason: null },
            });
        })
        .addCase(finishedDismissed, (state) => {
            const finished = Object.values(state.items.entities)
                .filter((item) => FINISHED.has(item.state))
                .map(({ id }) => id);
            uploadsAdapter.removeMany(state.items, finished);
        })
        .addCase(batchKindChanged, (state, { payload }) => {
            state.batchKind = payload;
        })
        // Nothing of an ended session stays (FR-30).
        .addCase(sessionEnded, () => initialState);
});

export default uploadsReducer;
