import type { VendorsRootState, VendorsState } from '@/features/vendors/types';

export const selectVendors = (state: VendorsRootState): VendorsState => state.vendors;

export const selectVendorCreate = (state: VendorsRootState): VendorsState['create'] =>
    state.vendors.create;
