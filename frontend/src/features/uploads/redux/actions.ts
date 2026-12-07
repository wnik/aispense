import { createAction } from '@reduxjs/toolkit';
import type { DocumentKind } from '@/features/documents';
import { registerFiles } from '@/features/uploads/api';
import type { UploadItem, UploadRejectReason } from '@/features/uploads/types';

interface Refusal {
    id: string;
    reason: UploadRejectReason;
}

/**
 * The user chose or dropped files. The files go to the module's file registry when the action is
 * created; the action carries only their serialisable descriptions (ADR-16).
 */
export const filesSelected = createAction('uploads/filesSelected', (files: readonly File[]) => ({
    payload: registerFiles(files),
}));
/** The selected files, described, each waiting with its own idempotency key. */
export const uploadsAdded = createAction<UploadItem[]>('uploads/uploadsAdded');
/** Refused for good: by the pre-check or by a final server answer (413, 415, other 4xx). */
export const uploadRejected = createAction<Refusal>('uploads/uploadRejected');
export const uploadStarted = createAction<{ id: string; attempt: number }>('uploads/uploadStarted');
export const uploadProgressed = createAction<{ id: string; percent: number }>(
    'uploads/uploadProgressed',
);
export const uploadSucceeded = createAction<string>('uploads/uploadSucceeded');
/** Given up after the automatic retries; the user may retry it. */
export const uploadFailed = createAction<Refusal>('uploads/uploadFailed');
export const uploadRetryRequested = createAction<string>('uploads/uploadRetryRequested');
export const finishedDismissed = createAction('uploads/finishedDismissed');
export const batchKindChanged = createAction<DocumentKind>('uploads/batchKindChanged');
