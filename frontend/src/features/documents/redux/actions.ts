import { createAction } from '@reduxjs/toolkit';
import type {
    CurrencyDto,
    DetailsInput,
    DocumentDto,
    DocumentKind,
    DocumentPageDto,
    DocumentSummaryDto,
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

// Saving one section of a document
export const detailsSubmitted = createAction<DetailsInput>('documents/detailsSubmitted');
export const extrasSubmitted = createAction<ExtrasInput>('documents/extrasSubmitted');
export const linesSubmitted = createAction<LinesInput>('documents/linesSubmitted');
export const kindChangeRequested = createAction<DocumentKind>('documents/kindChangeRequested');
export const documentSaved = createAction<DocumentDto>('documents/documentSaved');
export const saveRejected = createAction<FieldErrors>('documents/saveRejected');
export const saveFailed = createAction<string>('documents/saveFailed');

// Deleting
export const deleteRequested = createAction('documents/deleteRequested');
export const deleteCancelled = createAction('documents/deleteCancelled');
export const deleteConfirmed = createAction('documents/deleteConfirmed');
export const deleted = createAction<DocumentSummaryDto>('documents/deleted');
export const deleteFailed = createAction<string>('documents/deleteFailed');
