import type { DocumentKind } from '@/features/documents';
import { api } from '@/shared/api/client';
import {
    MAX_FILE_BYTES,
    PROGRESS_STEP_PERCENT,
    UPLOAD_TIMEOUT_MS,
    type UploadItem,
    type UploadRejectReason,
} from './types';

/*
 * The selected File objects, outside Redux (they are not serialisable and can be large). The key
 * is the upload's id, which is also its Idempotency-Key. A file leaves the registry once it is
 * stored or refused for good, and the whole registry is cleared when the session ends.
 */
const fileRegistry = new Map<string, File>();

/** Keeps the files and describes each as a waiting upload with a fresh idempotency key. */
export function registerFiles(files: readonly File[], kind: DocumentKind): UploadItem[] {
    return files.map((file) => {
        const id = crypto.randomUUID();
        fileRegistry.set(id, file);
        return {
            id,
            fileName: file.name,
            sizeBytes: file.size,
            kind,
            state: 'waiting',
            percent: 0,
            attempt: 0,
            reason: null,
        };
    });
}

export function registeredFile(id: string): File | undefined {
    return fileRegistry.get(id);
}

export function forgetFile(id: string): void {
    fileRegistry.delete(id);
}

export function forgetAllFiles(): void {
    fileRegistry.clear();
}

/** The leading bytes of the accepted formats: JPEG, PNG and PDF (`%PDF-`). */
const SIGNATURES: readonly (readonly number[])[] = [
    [0xff, 0xd8, 0xff],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    [0x25, 0x50, 0x44, 0x46, 0x2d],
];
const SIGNATURE_BYTES = 8;

/**
 * A convenience check before sending, by size and by content (never by name); the server checks
 * again and decides. Null when the file may be sent.
 */
export async function checkFile(file: File): Promise<UploadRejectReason | null> {
    if (file.size > MAX_FILE_BYTES) {
        return 'too_large';
    }
    const head = new Uint8Array(await file.slice(0, SIGNATURE_BYTES).arrayBuffer());
    const known = SIGNATURES.some((signature) =>
        signature.every((byte, index) => head[index] === byte),
    );
    return known ? null : 'unsupported_type';
}

export interface UploadRequest {
    file: File;
    kind: DocumentKind;
    /** The Idempotency-Key: the same for every attempt of one file. */
    key: string;
}

export interface UploadControls {
    signal: AbortSignal;
    /** Called with the sent share in steps of PROGRESS_STEP_PERCENT, each step once. */
    onProgress: (percent: number) => void;
}

/** POST /api/documents (multipart): stores the file as a draft; a replayed key stores nothing new. */
export async function uploadDocument(
    { file, kind, key }: UploadRequest,
    { signal, onProgress }: UploadControls,
): Promise<void> {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    let reported = 0;
    await api.post('/documents', form, {
        headers: { 'Idempotency-Key': key },
        signal,
        timeout: UPLOAD_TIMEOUT_MS,
        onUploadProgress: ({ loaded, total }) => {
            const share = total === undefined || total === 0 ? 0 : (loaded / total) * 100;
            const step = Math.floor(share / PROGRESS_STEP_PERCENT) * PROGRESS_STEP_PERCENT;
            if (step > reported) {
                reported = step;
                onProgress(step);
            }
        },
    });
}
