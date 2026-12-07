import { createSelector } from '@reduxjs/toolkit';
import type {
    CategoriesRootState,
    CategoriesState,
    CategoryDto,
    CategoryNode,
} from '@/features/categories/types';

export const selectCategories = (state: CategoriesRootState): CategoriesState => state.categories;

export const selectCategoryCreate = (state: CategoriesRootState): CategoriesState['create'] =>
    state.categories.create;

const selectOrdered = createSelector(
    [
        (state: CategoriesRootState) => state.categories.ids,
        (state: CategoriesRootState) => state.categories.byId,
    ],
    (ids, byId): CategoryDto[] => ids.flatMap((id) => byId[id] ?? []),
);

/**
 * The two-level tree in the server's order (system top-level in seed order, then own by name);
 * within a top-level category its system subcategories come before the user's own.
 */
export const selectCategoryTree = createSelector([selectOrdered], (all): CategoryNode[] =>
    all
        .filter(({ parentId }) => parentId === null)
        .map((category) => ({
            category,
            children: all
                .filter(({ parentId }) => parentId === category.id)
                .sort((a, b) => Number(b.system) - Number(a.system)),
        })),
);

/** The top-level categories, for the parent choice of a new category. */
export const selectTopLevelCategories = createSelector([selectCategoryTree], (tree) =>
    tree.map(({ category }) => category),
);
