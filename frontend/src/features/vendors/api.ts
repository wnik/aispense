import { api } from '@/shared/api/client';
import { VENDOR_SEARCH_LIMIT, type NewVendor, type VendorDto, type VendorPageDto } from './types';

const VENDORS_PATH = '/vendors';

/** GET /api/vendors?q=: the user's vendors whose name starts with the query. */
export async function searchVendors(query: string, signal: AbortSignal): Promise<VendorDto[]> {
    const res = await api.get<VendorPageDto>(VENDORS_PATH, {
        params: { q: query, limit: VENDOR_SEARCH_LIMIT },
        signal,
    });
    return res.data.items;
}

/** POST /api/vendors: 201 a new vendor, 200 the existing one. */
export async function createVendor(vendor: NewVendor): Promise<VendorDto> {
    const res = await api.post<VendorDto>(VENDORS_PATH, vendor);
    return res.data;
}
