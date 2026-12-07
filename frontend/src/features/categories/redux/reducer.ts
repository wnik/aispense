import { createReducer } from '@reduxjs/toolkit';
import type { CategoriesState } from '@/features/categories/types';
import { sessionEnded } from '@/features/users';
import {
    categoriesFailed,
    categoriesLoaded,
    categoriesRequested,
    categoryCreated,
    categoryCreateFailed,
    categoryCreateRejected,
    categoryCreateRequested,
    categoryCreateReset,
} from './actions';

const idleCreate: CategoriesState['create'] = {
    status: 'idle',
    fieldErrors: {},
    error: null,
    createdId: null,
};

const initialState: CategoriesState = {
    ids: [],
    byId: {},
    status: 'idle',
    error: null,
    create: idleCreate,
};

const categoriesReducer = createReducer<CategoriesState>(initialState, (builder) => {
    builder
        .addCase(categoriesRequested, (state) => {
            if (state.status !== 'succeeded') {
                state.status = 'loading';
                state.error = null;
            }
        })
        .addCase(categoriesLoaded, (state, { payload }) => {
            state.status = 'succeeded';
            state.ids = payload.map(({ id }) => id);
            state.byId = Object.fromEntries(payload.map((category) => [category.id, category]));
        })
        .addCase(categoriesFailed, (state, { payload }) => {
            state.status = 'failed';
            state.error = payload;
        })
        .addCase(categoryCreateRequested, (state) => {
            state.create = { ...idleCreate, status: 'loading' };
        })
        .addCase(categoryCreated, (state, { payload }) => {
            // A 200 answer returns an existing category: upsert, never duplicate.
            if (!(payload.id in state.byId)) {
                state.ids.push(payload.id);
            }
            state.byId[payload.id] = payload;
            state.create = { ...idleCreate, status: 'succeeded', createdId: payload.id };
        })
        .addCase(categoryCreateRejected, (state, { payload }) => {
            state.create = { ...idleCreate, status: 'failed', fieldErrors: payload };
        })
        .addCase(categoryCreateFailed, (state, { payload }) => {
            state.create = { ...idleCreate, status: 'failed', error: payload };
        })
        .addCase(categoryCreateReset, (state) => {
            state.create = idleCreate;
        })
        .addCase(sessionEnded, () => initialState);
});

export default categoriesReducer;
