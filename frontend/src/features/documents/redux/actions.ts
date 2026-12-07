import { createAction } from '@reduxjs/toolkit';
import type {
    CurrencyDto,
    DetailsInput,
    DocumentDto,
    DocumentKind,
    DocumentPageDto,
    DocumentSummaryDto,
    EditorSection,
    ExtrasInput,
    LinesInput,
    SummaryDto,
} from '@/features/documents/types';

/** Rejected input: the server's message per field (`amount`, `items[2].quantity`). */
type FieldErrors = Record<string, string>;

// The list and the count of drafts
export const listRequested = createAction<{ draftsOnly: boolean }>('documents/listRequested');
export const listLoaded = createAction<DocumentPageDto>('documents/listLoaded');
export const listFailed = createAction<string>('documents/listFailed');
/** A background reload failed: the loaded list stays, with a note. */
export const refreshFailed = createAction<string>('documents/refreshFailed');
export const moreRequested = createAction('documents/moreRequested');
export const moreLoaded = createAction<DocumentPageDto>('documents/moreLoaded');
export const moreFailed = createAction<string>('documents/moreFailed');
export const summaryLoaded = createAction<SummaryDto>('documents/summaryLoaded');
/** Documents were added, changed or removed: reload the loaded list and the count. */
export const documentsChanged = createAction('documents/documentsChanged');

// One document
export const detailOpened = createAction<string>('documents/detailOpened');
export const detailLoaded = createAction<DocumentDto>('documents/detailLoaded');
export const detailFailed = createAction<string>('documents/detailFailed');
export const currenciesLoaded = createAction<CurrencyDto[]>('documents/currenciesLoaded');

// Saving one section of a document. Each change names the document it was made on, so a save
// still running when the user opens another document is sent to, and applied to, its own one.

/** A change to the document `id`. */
interface Change<Input> {
    id: string;
    input: Input;
}

/** The outcome of saving one section of the document `id`. */
interface Outcome<Result> {
    id: string;
    section: EditorSection;
    result: Result;
}

export const detailsSubmitted = createAction<Change<DetailsInput>>('documents/detailsSubmitted');
export const extrasSubmitted = createAction<Change<ExtrasInput>>('documents/extrasSubmitted');
export const linesSubmitted = createAction<Change<LinesInput>>('documents/linesSubmitted');
export const kindChangeRequested = createAction<Change<DocumentKind>>(
    'documents/kindChangeRequested',
);
export const documentSaved = createAction<Outcome<DocumentDto>>('documents/documentSaved');
export const saveRejected = createAction<Outcome<FieldErrors>>('documents/saveRejected');
export const saveFailed = createAction<Outcome<string>>('documents/saveFailed');

// Deleting
export const deleteRequested = createAction('documents/deleteRequested');
export const deleteCancelled = createAction('documents/deleteCancelled');
export const deleteConfirmed = createAction('documents/deleteConfirmed');
export const deleted = createAction<DocumentSummaryDto>('documents/deleted');
export const deleteFailed = createAction<string>('documents/deleteFailed');
