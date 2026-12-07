import { createAction } from '@reduxjs/toolkit';
import type { NewVendor, VendorDto } from '@/features/vendors/types';

export const vendorQueryChanged = createAction<string>('vendors/vendorQueryChanged');
export const vendorsFound = createAction<VendorDto[]>('vendors/vendorsFound');
export const vendorSearchFailed = createAction<string>('vendors/vendorSearchFailed');

export const vendorCreateRequested = createAction<NewVendor>('vendors/vendorCreateRequested');
export const vendorCreated = createAction<VendorDto>('vendors/vendorCreated');
export const vendorCreateRejected = createAction<Record<string, string>>(
    'vendors/vendorCreateRejected',
);
export const vendorCreateFailed = createAction<string>('vendors/vendorCreateFailed');
export const vendorCreateReset = createAction('vendors/vendorCreateReset');
