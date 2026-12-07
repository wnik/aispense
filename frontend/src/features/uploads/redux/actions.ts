import { createAction } from '@reduxjs/toolkit';
import type { DocumentKind } from '@/features/documents';
import type { UploadItem, UploadRejectReason } from '@/features/uploads/types';

interface Refusal {
    id: string;
    reason: UploadRejectReason;
}

/**
 * The user chose or dropped files. The payload holds File objects, so the store's serialisability
 * check skips this one action (see FILE_ACTIONS); the saga registers the files and adds them.
 */
export const filesSelected = createAction<File[]>('uploads/filesSelected');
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
