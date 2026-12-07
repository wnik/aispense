import { api } from '@/shared/api/client';
import type { CategoryDto, CategoryListDto, NewCategory } from './types';

const CATEGORIES_PATH = '/categories';

/** GET /api/categories: the system categories and the user's own (at most 256). */
export async function fetchCategories(signal: AbortSignal): Promise<CategoryDto[]> {
    const res = await api.get<CategoryListDto>(CATEGORIES_PATH, { signal });
    return res.data.items;
}

/** POST /api/categories: 201 a new category, 200 the existing one of the same name and scope. */
export async function createCategory(category: NewCategory): Promise<CategoryDto> {
    const res = await api.post<CategoryDto>(CATEGORIES_PATH, category);
    return res.data;
}
