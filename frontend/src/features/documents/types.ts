import type { CategoryRef } from '@/features/categories';
import type { Address } from '@/features/vendors';

export type DocumentKind = 'receipt' | 'invoice' | 'bill';
/** `details_missing` and `complete` today; document-ocr adds more (unknown ones show neutrally). */
export type DocumentStatus = 'details_missing' | 'complete' | (string & {});
export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'other';
export type VatRate = '23' | '8' | '5' | '0' | 'zw' | 'np';
export type UnitOfMeasure =
    'pcs' | 'kg' | 'g' | 'l' | 'ml' | 'kWh' | 'm3' | 'h' | 'service' | 'other';
export type RequestStatus = 'idle' | 'loading' | 'succeeded' | 'failed';

export const DOCUMENTS_PATH = '/documents';
export const LIST_PAGE_SIZE = 25;
export const DEFAULT_CURRENCY = 'PLN';

export function documentPath(id: string): string {
    return `${DOCUMENTS_PATH}/${id}`;
}

/**
 * A same-origin link to the stored file (GET /api/documents/{id}/file): the browser opens it and
 * the HttpOnly session cookie authorises it; no token in the URL.
 */
export function documentFileUrl(id: string, disposition: 'inline' | 'attachment'): string {
    return `/api/documents/${encodeURIComponent(id)}/file?disposition=${disposition}`;
}

export const KIND_LABELS: Readonly<Record<DocumentKind, string>> = {
    receipt: 'Receipt',
    invoice: 'Invoice',
    bill: 'Bill',
};

/** The kinds as options of a kind select, in the order receipt, invoice, bill. */
export const KIND_OPTIONS = Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label }));

export function isDocumentKind(value: string): value is DocumentKind {
    return value in KIND_LABELS;
}

export const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
    cash: 'Cash',
    card: 'Card',
    transfer: 'Bank transfer',
    other: 'Other',
};

export const VAT_RATE_LABELS: Readonly<Record<VatRate, string>> = {
    '23': '23 %',
    '8': '8 %',
    '5': '5 %',
    '0': '0 %',
    zw: 'Exempt (zw)',
    np: 'Not subject (np)',
};

/** Display labels of the units; the API value is the key (FR-46). */
export const UNIT_LABELS: Readonly<Record<UnitOfMeasure, string>> = {
    pcs: 'szt.',
    kg: 'kg',
    g: 'g',
    l: 'l',
    ml: 'ml',
    kWh: 'kWh',
    m3: 'm³',
    h: 'godz.',
    service: 'usł.',
    other: 'inne',
};

export function isVatRate(value: string): value is VatRate {
    return value in VAT_RATE_LABELS;
}

export function isUnitOfMeasure(value: string): value is UnitOfMeasure {
    return value in UNIT_LABELS;
}

export function isPaymentMethod(value: string): value is PaymentMethod {
    return value in PAYMENT_METHOD_LABELS;
}

const STATUS_LABELS: Readonly<Record<string, string>> = {
    details_missing: 'Details missing',
    complete: 'Complete',
};

/** The status as text; a status this version does not know yet reads "Processing" (NFR-38). */
export function statusLabel(status: DocumentStatus): string {
    return STATUS_LABELS[status] ?? 'Processing';
}

export interface DocumentSummaryDto {
    id: string;
    status: DocumentStatus;
    kind: DocumentKind;
    uploadedAt: string;
    fileName: string;
    contentType: string;
    expenseDate: string | null;
    amount: string | null;
    currency: string | null;
    vendor: { id: string; name: string } | null;
    category: CategoryRef | null;
}

export interface ItemDto {
    id: string;
    position: number;
    description: string;
    quantity: string;
    unit: UnitOfMeasure | null;
    unitPrice: string;
    discount: string;
    lineTotal: string;
    vatRate: VatRate | null;
    category: CategoryRef | null;
}

export interface VatLineDto {
    rate: VatRate;
    net: string;
    vat: string;
    gross: string;
}

export interface BillingPeriod {
    from: string;
    to: string;
}

export interface Buyer {
    name: string;
    taxId: string | null;
    address: Address | null;
}

export interface DocumentDto extends Omit<DocumentSummaryDto, 'vendor'> {
    updatedAt: string;
    sizeBytes: number;
    vendor: { id: string; name: string; taxId: string | null; address: Address | null } | null;
    documentNumber: string | null;
    issueDate: string | null;
    saleDate: string | null;
    dueDate: string | null;
    billingPeriod: BillingPeriod | null;
    paymentMethod: PaymentMethod | null;
    placeOfPurchase: Address | null;
    buyer: Buyer | null;
    items: ItemDto[];
    vatLines: VatLineDto[];
}

export interface DocumentPageDto {
    items: DocumentSummaryDto[];
    nextCursor: string | null;
}

export interface SummaryDto {
    draftCount: number;
    draftCountCapped: boolean;
}

export interface CurrencyDto {
    code: string;
    minorDigits: number;
}

/** PUT /documents/{id}/details. */
export interface DetailsInput {
    amount: string;
    currency: string;
    expenseDate: string;
    vendorId: string;
    categoryId: string;
}

/** PATCH /documents/{id} (merge patch; null clears a value). */
export interface ExtrasInput {
    kind?: DocumentKind;
    documentNumber?: string | null;
    issueDate?: string | null;
    saleDate?: string | null;
    dueDate?: string | null;
    billingPeriod?: BillingPeriod | null;
    paymentMethod?: PaymentMethod | null;
    placeOfPurchase?: Address | null;
    buyer?: Buyer | null;
}

export interface ItemInput {
    description: string;
    quantity: string;
    unit: UnitOfMeasure | null;
    unitPrice: string;
    discount: string;
    lineTotal: string;
    vatRate: VatRate | null;
    categoryId: string | null;
}

/** PUT /documents/{id}/lines: the full list of items and VAT lines. */
export interface LinesInput {
    items: ItemInput[];
    vatLines: VatLineDto[];
}

export type EditorSection = 'details' | 'extras' | 'lines' | 'kind';

/** The save state of one separately saved section of the document page. */
export interface SectionState {
    status: RequestStatus;
    fieldErrors: Record<string, string>;
    error: string | null;
}

export interface DocumentsState {
    list: {
        status: RequestStatus;
        draftsOnly: boolean;
        ids: string[];
        byId: Record<string, DocumentSummaryDto>;
        nextCursor: string | null;
        moreStatus: RequestStatus;
        error: string | null;
        /** A background reload failed; the loaded entries stay shown. */
        refreshError: string | null;
    };
    summary: { draftCount: number; capped: boolean } | null;
    detail: {
        id: string | null;
        status: RequestStatus;
        document: DocumentDto | null;
        error: string | null;
        /** The kind last chosen while its change is still being saved; shown in the select. */
        requestedKind: DocumentKind | null;
    };
    /** One save state per section: saves of different sections never share a status. */
    editor: Record<EditorSection, SectionState>;
    /**
     * Saves sent or queued and not yet answered, per document and section: a section settles on
     * the answer to its newest change only, and a document is loaded after its pending saves.
     */
    pendingSaves: Record<string, Record<EditorSection, number>>;
    deletion: {
        isConfirming: boolean;
        status: RequestStatus;
        error: string | null;
        /** The id of the document deleted last: its page then returns to the Documents page. */
        deletedId: string | null;
        /** The file name of the document deleted last, announced on the Documents page. */
        deletedName: string | null;
    };
    currencies: CurrencyDto[];
}

/** The part of the application state this module owns, under the key `documents`. */
export interface DocumentsRootState {
    documents: DocumentsState;
}
