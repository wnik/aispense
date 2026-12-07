import { createReducer } from '@reduxjs/toolkit';
import { sessionEnded } from '@/features/users';
import type { VendorsState } from '@/features/vendors/types';
import {
    vendorCreated,
    vendorCreateFailed,
    vendorCreateRejected,
    vendorCreateRequested,
    vendorCreateReset,
    vendorQueryChanged,
    vendorsFound,
    vendorSearchFailed,
} from './actions';

const idleCreate: VendorsState['create'] = {
    status: 'idle',
    fieldErrors: {},
    error: null,
    created: null,
};

const initialState: VendorsState = {
    query: '',
    results: [],
    status: 'idle',
    error: null,
    create: idleCreate,
};

const vendorsReducer = createReducer<VendorsState>(initialState, (builder) => {
    builder
        .addCase(vendorQueryChanged, (state, { payload }) => {
            state.query = payload;
            state.status = 'loading';
            state.error = null;
        })
        .addCase(vendorsFound, (state, { payload }) => {
            state.results = payload;
            state.status = 'succeeded';
        })
        .addCase(vendorSearchFailed, (state, { payload }) => {
            state.status = 'failed';
            state.error = payload;
        })
        .addCase(vendorCreateRequested, (state) => {
            state.create = { ...idleCreate, status: 'loading' };
        })
        .addCase(vendorCreated, (state, { payload }) => {
            state.create = { ...idleCreate, status: 'succeeded', created: payload };
        })
        .addCase(vendorCreateRejected, (state, { payload }) => {
            state.create = { ...idleCreate, status: 'failed', fieldErrors: payload };
        })
        .addCase(vendorCreateFailed, (state, { payload }) => {
            state.create = { ...idleCreate, status: 'failed', error: payload };
        })
        .addCase(vendorCreateReset, (state) => {
            state.create = idleCreate;
        })
        .addCase(sessionEnded, () => initialState);
});

export default vendorsReducer;
