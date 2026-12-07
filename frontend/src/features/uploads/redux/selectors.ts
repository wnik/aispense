import { createSelector } from '@reduxjs/toolkit';
import {
    PANEL_ROW_LIMIT,
    type UploadItem,
    type UploadsRootState,
    type UploadState,
    type UploadSummary,
} from '@/features/uploads/types';
import { uploadsAdapter } from './reducer';

const adapterSelectors = uploadsAdapter.getSelectors(
    (state: UploadsRootState) => state.uploads.items,
);

export const selectUpload = adapterSelectors.selectById;
export const selectBatchKind = (
    state: UploadsRootState,
): UploadsRootState['uploads']['batchKind'] => state.uploads.batchKind;

const EMPTY_SUMMARY: UploadSummary = {
    total: 0,
    waiting: 0,
    uploading: 0,
    done: 0,
    failed: 0,
    rejected: 0,
};

export const selectUploadSummary = createSelector(
    [adapterSelectors.selectAll],
    (items): UploadSummary => {
        const summary = { ...EMPTY_SUMMARY, total: items.length };
        for (const { state } of items) {
            summary[state] += 1;
        }
        return summary;
    },
);

/** Rows the user must act on or watch come first. */
const PANEL_ORDER: readonly UploadState[] = ['rejected', 'failed', 'uploading', 'waiting', 'done'];

/** The panel's rows: at most PANEL_ROW_LIMIT, so 100+ files keep the DOM small (NFR-22). */
export const selectPanelRows = createSelector(
    [adapterSelectors.selectAll],
    (items): readonly UploadItem[] => {
        const rows: UploadItem[] = [];
        for (const state of PANEL_ORDER) {
            for (const item of items) {
                if (rows.length >= PANEL_ROW_LIMIT) {
                    return rows;
                }
                if (item.state === state) {
                    rows.push(item);
                }
            }
        }
        return rows;
    },
);
