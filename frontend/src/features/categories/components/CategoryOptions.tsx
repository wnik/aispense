import type { ReactElement } from 'react';
import { categoryLabel, type CategoryNode } from '@/features/categories/types';
import SearchSelectOption from '@/shared/ui/search-select-field/SearchSelectOption';

interface CategoryOptionsProps {
    readonly tree: readonly CategoryNode[];
}

/**
 * Each top-level category (selectable) followed by its subcategories, indented and shown with
 * their parent ("Paliwo — Transport"); each option names its level for screen readers after its
 * visible text ("Paliwo — Transport (subcategory)").
 *
 * A flat list on purpose: a subcategory found by its own name or its parent's stays readable on
 * its own, and filtered sections of React Aria collections crash React's development build.
 */
export default function CategoryOptions({ tree }: CategoryOptionsProps): ReactElement {
    return (
        <>
            {tree.map(({ category, children }) => {
                const parentLabel = categoryLabel(category.name, category.system);
                return [
                    <SearchSelectOption
                        key={category.id}
                        id={category.id}
                        text={parentLabel}
                        hiddenSuffix=" (main category)"
                    />,
                    ...children.map((child) => {
                        const label = categoryLabel(child.name, child.system);
                        return (
                            <SearchSelectOption
                                key={child.id}
                                id={child.id}
                                text={`${label} — ${parentLabel}`}
                                hiddenSuffix=" (subcategory)"
                                isNested
                            />
                        );
                    }),
                ];
            })}
        </>
    );
}
