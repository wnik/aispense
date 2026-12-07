/** A postal address; every part is optional. `country` is an ISO 3166-1 alpha-2 code. */
export interface Address {
    street: string | null;
    postalCode: string | null;
    city: string | null;
    country: string | null;
}

/** A vendor as `GET /api/vendors` lists it. */
export interface VendorDto {
    id: string;
    name: string;
    taxId: string | null;
}

/** The chosen vendor as the picker reports it (also the shape inside a document summary). */
export interface VendorChoice {
    id: string;
    name: string;
}

export interface VendorPageDto {
    items: VendorDto[];
    nextCursor: string | null;
}

/** `POST /api/vendors`: an existing vendor (same tax id, or same name without one) is returned. */
export interface NewVendor {
    name: string;
    taxId: string | null;
    address: Address | null;
}

export type RequestStatus = 'idle' | 'loading' | 'succeeded' | 'failed';

export interface VendorsState {
    query: string;
    results: VendorDto[];
    status: RequestStatus;
    error: string | null;
    create: {
        status: RequestStatus;
        fieldErrors: Record<string, string>;
        error: string | null;
        /** The vendor just created (or found), for the picker to select. */
        created: VendorDto | null;
    };
}

/** The part of the application state this module owns, under the key `vendors`. */
export interface VendorsRootState {
    vendors: VendorsState;
}

export const VENDOR_SEARCH_DEBOUNCE_MS = 300;
export const VENDOR_SEARCH_LIMIT = 10;

export const EMPTY_ADDRESS: Address = { street: null, postalCode: null, city: null, country: null };
