import { api } from '@/shared/api/client';
import type {
    CurrencyDto,
    DetailsInput,
    DocumentDto,
    DocumentPageDto,
    ExtrasInput,
    LinesInput,
    SummaryDto,
} from './types';
import { LIST_PAGE_SIZE } from './types';

const DOCUMENTS = '/documents';
const DRAFT_STATUS = 'details_missing';

export interface ListQuery {
    draftsOnly: boolean;
    cursor: string | null;
}

/** GET /api/documents: one keyset page, newest first; drafts only when asked. */
export async function fetchDocuments(
    { draftsOnly, cursor }: ListQuery,
    signal: AbortSignal,
): Promise<DocumentPageDto> {
    const params = {
        limit: LIST_PAGE_SIZE,
        ...(draftsOnly ? { status: DRAFT_STATUS } : {}),
        ...(cursor === null ? {} : { cursor }),
    };
    const res = await api.get<DocumentPageDto>(DOCUMENTS, { params, signal });
    return res.data;
}

/** GET /api/documents/summary: how many documents still need details. */
export async function fetchSummary(signal: AbortSignal): Promise<SummaryDto> {
    const res = await api.get<SummaryDto>(`${DOCUMENTS}/summary`, { signal });
    return res.data;
}

export async function fetchDocument(id: string, signal: AbortSignal): Promise<DocumentDto> {
    const res = await api.get<DocumentDto>(`${DOCUMENTS}/${id}`, { signal });
    return res.data;
}

/** PUT /api/documents/{id}/details: the required details; the document becomes complete. */
export async function putDetails(id: string, details: DetailsInput): Promise<DocumentDto> {
    const res = await api.put<DocumentDto>(`${DOCUMENTS}/${id}/details`, details);
    return res.data;
}

/** PATCH /api/documents/{id}: kind and optional data (merge patch; null clears). */
export async function patchDocument(id: string, changes: ExtrasInput): Promise<DocumentDto> {
    const res = await api.patch<DocumentDto>(`${DOCUMENTS}/${id}`, changes, {
        headers: { 'Content-Type': 'application/merge-patch+json' },
    });
    return res.data;
}

/** PUT /api/documents/{id}/lines: replaces all items and VAT lines. */
export async function putLines(id: string, lines: LinesInput): Promise<DocumentDto> {
    const res = await api.put<DocumentDto>(`${DOCUMENTS}/${id}/lines`, lines);
    return res.data;
}

export async function deleteDocument(id: string): Promise<void> {
    await api.delete(`${DOCUMENTS}/${id}`);
}

export async function fetchCurrencies(signal: AbortSignal): Promise<CurrencyDto[]> {
    const res = await api.get<{ items: CurrencyDto[] }>('/currencies', { signal });
    return res.data.items;
}
