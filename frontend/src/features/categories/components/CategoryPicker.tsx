import { useEffect, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { categoriesRequested } from '@/features/categories/redux/actions';
import { selectCategories, selectCategoryTree } from '@/features/categories/redux/selectors';
import Alert from '@/shared/ui/alert/Alert';
import Button from '@/shared/ui/button/Button';
import SearchSelectField from '@/shared/ui/search-select-field/SearchSelectField';
import { cssClass } from '@/shared/ui/styles/cssClass';
import CategoryAdder from './CategoryAdder';
import CategoryOptions from './CategoryOptions';
import styles from './CategoryPicker.module.scss';

interface CategoryPickerProps {
    readonly label: string;
    readonly value: string | null;
    readonly onChange: (categoryId: string | null) => void;
    readonly errorMessage?: string | null | undefined;
    readonly description?: string | undefined;
    readonly isRequired?: boolean | undefined;
    /** Offer "Add category" (the details form); the item editor only chooses. */
    readonly allowsCreate?: boolean | undefined;
}

/** A searchable two-level category select; the list is loaded once per session. */
export default function CategoryPicker({
    label,
    value,
    onChange,
    errorMessage,
    description,
    isRequired,
    allowsCreate,
}: CategoryPickerProps): ReactElement {
    const dispatch = useDispatch();
    const tree = useSelector(selectCategoryTree);
    const { status, error } = useSelector(selectCategories);
    useEffect(() => {
        dispatch(categoriesRequested());
    }, [dispatch]);
    const hint = status === 'loading' ? 'Loading categories…' : description;
    return (
        <div className={cssClass(styles, 'root')}>
            <SearchSelectField
                label={label}
                placeholder="Choose a category"
                selectedKey={value}
                onSelectionChange={onChange}
                emptyText="No category matches."
                errorMessage={errorMessage}
                isRequired={isRequired}
                description={hint}
            >
                <CategoryOptions tree={tree} />
            </SearchSelectField>
            {error === null ? null : (
                <Alert
                    message={error}
                    action={
                        <Button variant="secondary" onPress={() => dispatch(categoriesRequested())}>
                            Try again
                        </Button>
                    }
                />
            )}
            {allowsCreate === true ? <CategoryAdder onAdded={onChange} /> : null}
        </div>
    );
}
