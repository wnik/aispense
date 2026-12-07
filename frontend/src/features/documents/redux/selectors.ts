import { createSelector } from '@reduxjs/toolkit';
import type {
    DocumentDto,
    DocumentKind,
    DocumentsRootState,
    DocumentsState,
    DocumentSummaryDto,
    EditorSection,
} from '@/features/documents/types';
import { formatMinorUnits, fractionDigits, toMinorUnits } from '@/shared/lib/decimal';

export const selectList = (state: DocumentsRootState): DocumentsState['list'] =>
    state.documents.list;

export const selectListEntries = createSelector(
    [
        (state: DocumentsRootState) => state.documents.list.ids,
        (state: DocumentsRootState) => state.documents.list.byId,
    ],
    (ids, byId): DocumentSummaryDto[] => ids.flatMap((id) => byId[id] ?? []),
);

export const selectSummary = (state: DocumentsRootState): DocumentsState['summary'] =>
    state.documents.summary;

export const selectDetail = (state: DocumentsRootState): DocumentsState['detail'] =>
    state.documents.detail;

export const selectEditor = (state: DocumentsRootState): DocumentsState['editor'] =>
    state.documents.editor;

/** The kind chosen while its change is still being saved, else null. */
export const selectRequestedKind = (state: DocumentsRootState): DocumentKind | null =>
    state.documents.detail.requestedKind;

/** Whether saves of document `id` are queued or sent and not yet answered. */
export const selectHasPendingSaves = (state: DocumentsRootState, id: string): boolean =>
    Object.values(state.documents.pendingSaves[id] ?? {}).some((count) => count > 0);

/** The save state of one section of the document page (other sections' saves do not count). */
export interface SectionView {
    isSaving: boolean;
    isSaved: boolean;
    fieldErrors: Record<string, string>;
    error: string | null;
}

export function sectionView(editor: DocumentsState['editor'], section: EditorSection): SectionView {
    const { status, fieldErrors, error } = editor[section];
    return {
        isSaving: status === 'loading',
        isSaved: status === 'succeeded',
        fieldErrors,
        error,
    };
}

export const selectDeletion = (state: DocumentsRootState): DocumentsState['deletion'] =>
    state.documents.deletion;

export const selectCurrencies = (state: DocumentsRootState): DocumentsState['currencies'] =>
    state.documents.currencies;

/**
 * The total minus the sum of the items' line totals, exact on minor units ("0.00" when they
 * match); null without a total or items. The server formats amounts with the currency's digits.
 */
function itemsDifference(document: DocumentDto): string | null {
    if (document.amount === null || document.items.length === 0) {
        return null;
    }
    const digits = fractionDigits(document.amount);
    let rest = toMinorUnits(document.amount, digits) ?? 0n;
    for (const item of document.items) {
        rest -= toMinorUnits(item.lineTotal, digits) ?? 0n;
    }
    return formatMinorUnits(rest, digits);
}

export const selectItemsDifference = createSelector(
    [(state: DocumentsRootState) => state.documents.detail.document],
    (document): string | null => (document === null ? null : itemsDifference(document)),
);
