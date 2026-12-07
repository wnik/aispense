// Public API of the categories module. Other modules import from '@/features/categories' only.
export { default as CategoryPicker } from './components/CategoryPicker';
export { default as categoriesReducer } from './redux/reducer';
export { categoriesSaga } from './redux/sagas';
export { categoryRefLabel } from './types';
export type { CategoriesState, CategoryRef } from './types';
