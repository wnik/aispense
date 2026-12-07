import type { EntityState } from '@reduxjs/toolkit';
import type { DocumentKind } from '@/features/documents';

/** Where one file of a batch is: queued, being sent, stored, given up, or refused for good. */
export type UploadState = 'waiting' | 'uploading' | 'done' | 'failed' | 'rejected';

/** Why a file was refused (`rejected`) or given up after retries (`failed`). */
export type UploadRejectReason =
    'too_large' | 'unsupported_type' | 'invalid' | 'rate_limited_exhausted' | 'retries_exhausted';

/** A selected file, registered in the module's file registry under its id (serialisable). */
export interface SelectedFile {
    /** Also the `Idempotency-Key` of every attempt for this file. */
    id: string;
    fileName: string;
    sizeBytes: number;
}

/** One selected file as Redux sees it; the File itself stays in the module's file registry. */
export interface UploadItem {
    /** Also the `Idempotency-Key` of every attempt for this file. */
    id: string;
    fileName: string;
    sizeBytes: number;
    kind: DocumentKind;
    state: UploadState;
    /** 0–100 in steps of PROGRESS_STEP_PERCENT; only ever increases within an attempt. */
    percent: number;
    attempt: number;
    reason: UploadRejectReason | null;
}

export interface UploadsState {
    items: EntityState<UploadItem, string>;
    /** The kind the next selected files get. */
    batchKind: DocumentKind;
}

export interface UploadsRootState {
    uploads: UploadsState;
}

/** Counts per state, the source of the total bar and the live-region summary. */
export interface UploadSummary {
    total: number;
    waiting: number;
    uploading: number;
    done: number;
    failed: number;
    rejected: number;
}

/** 10 MiB, the server's limit (FR-2). */
export const MAX_FILE_BYTES = 10_485_760;
export const UPLOAD_CONCURRENCY = 3;
export const UPLOAD_MAX_ATTEMPTS = 5;
/** Waits before attempts 2..5; up to 20 % jitter is added; `Retry-After` wins (capped). */
export const RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000];
export const RETRY_JITTER = 0.2;
export const RETRY_AFTER_CAP_MS = 60_000;
export const UPLOAD_TIMEOUT_MS = 120_000;
export const PROGRESS_STEP_PERCENT = 5;
export const DOCUMENTS_REFRESH_THROTTLE_MS = 2000;
export const PANEL_ROW_LIMIT = 50;
/** The live-region summary is announced at most this often while a batch runs. */
export const ANNOUNCE_INTERVAL_MS = 5000;

/** What the picker offers; dropped files of any type are checked by content. */
export const ACCEPTED_TYPES: readonly string[] = [
    'image/jpeg',
    'image/png',
    'application/pdf',
    '.jpg',
    '.jpeg',
    '.png',
    '.pdf',
];

export const REASON_TEXT: Readonly<Record<UploadRejectReason, string>> = {
    too_large: 'File too large: the limit is 10 MB.',
    unsupported_type: 'Not a JPEG, PNG or PDF file.',
    invalid: 'The server refused this file.',
    rate_limited_exhausted: 'Too many uploads at once; try again in a minute.',
    retries_exhausted: 'Upload failed after several attempts (server or network problem).',
};
