import { createSelector } from '@reduxjs/toolkit';
import type {
    DocumentDto,
    DocumentsRootState,
    DocumentsState,
    DocumentSummaryDto,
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

/** The save state of one section of the document page (other sections' saves do not count). */
export interface SectionView {
    isSaving: boolean;
    isSaved: boolean;
    fieldErrors: Record<string, string>;
    error: string | null;
}

const NO_ERRORS: Record<string, string> = {};

export function sectionView(
    editor: DocumentsState['editor'],
    section: NonNullable<DocumentsState['editor']['section']>,
): SectionView {
    const isMine = editor.section === section;
    return {
        isSaving: isMine && editor.status === 'loading',
        isSaved: isMine && editor.status === 'succeeded',
        fieldErrors: isMine ? editor.fieldErrors : NO_ERRORS,
        error: isMine ? editor.error : null,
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
