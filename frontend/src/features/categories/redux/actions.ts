import { createAction } from '@reduxjs/toolkit';
import type { CategoryDto, NewCategory } from '@/features/categories/types';

export const categoriesRequested = createAction('categories/categoriesRequested');
export const categoriesLoaded = createAction<CategoryDto[]>('categories/categoriesLoaded');
export const categoriesFailed = createAction<string>('categories/categoriesFailed');

export const categoryCreateRequested = createAction<NewCategory>(
    'categories/categoryCreateRequested',
);
export const categoryCreated = createAction<CategoryDto>('categories/categoryCreated');
export const categoryCreateRejected = createAction<Record<string, string>>(
    'categories/categoryCreateRejected',
);
export const categoryCreateFailed = createAction<string>('categories/categoryCreateFailed');
export const categoryCreateReset = createAction('categories/categoryCreateReset');
