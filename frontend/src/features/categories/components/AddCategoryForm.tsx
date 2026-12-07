import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { categoryCreateRequested, categoryCreateReset } from '@/features/categories/redux/actions';
import {
    selectCategoryCreate,
    selectTopLevelCategories,
} from '@/features/categories/redux/selectors';
import { categoryLabel } from '@/features/categories/types';
import Alert from '@/shared/ui/alert/Alert';
import FormActions from '@/shared/ui/form/FormActions';
import { useFocusFirstInvalid } from '@/shared/ui/form/useFocusFirstInvalid';
import FormGroup from '@/shared/ui/form-group/FormGroup';
import type { SelectOption } from '@/shared/ui/select-field/SelectField';
import SelectField from '@/shared/ui/select-field/SelectField';
import TextField from '@/shared/ui/text-field/TextField';

const TOP_LEVEL = '';

interface AddCategoryFormProps {
    readonly onAdded: (categoryId: string) => void;
    readonly onCancel: () => void;
}

function useParentOptions(): SelectOption[] {
    const topLevel = useSelector(selectTopLevelCategories);
    return useMemo(
        () => [
            { value: TOP_LEVEL, label: 'None: top-level category' },
            ...topLevel.map((c) => ({ value: c.id, label: categoryLabel(c.name, c.system) })),
        ],
        [topLevel],
    );
}

/**
 * Adds an own category, top-level or under a top-level one. A group inside the details form (a
 * form may not nest a form); the server decides validity and its messages show on the fields.
 */
export default function AddCategoryForm({ onAdded, onCancel }: AddCategoryFormProps): ReactElement {
    const dispatch = useDispatch();
    const create = useSelector(selectCategoryCreate);
    const parentOptions = useParentOptions();
    const [name, setName] = useState('');
    const [parentId, setParentId] = useState(TOP_LEVEL);
    const groupRef = useFocusFirstInvalid<HTMLDivElement>(create.fieldErrors);
    useEffect(() => {
        if (create.createdId !== null) {
            onAdded(create.createdId);
            dispatch(categoryCreateReset());
        }
    }, [create.createdId, onAdded, dispatch]);
    const save = (): void => {
        dispatch(
            categoryCreateRequested({ name, parentId: parentId === TOP_LEVEL ? null : parentId }),
        );
    };
    const actions = (
        <FormActions
            saveLabel="Save category"
            isSaving={create.status === 'loading'}
            onSave={save}
            onCancel={onCancel}
        />
    );
    return (
        <FormGroup title="New category" ref={groupRef} actions={actions}>
            <TextField
                label="Category name"
                value={name}
                onChange={setName}
                maxLength={50}
                errorMessage={create.fieldErrors['name'] ?? null}
            />
            <SelectField
                label="Parent category"
                value={parentId}
                onChange={setParentId}
                options={parentOptions}
                errorMessage={create.fieldErrors['parentId'] ?? null}
            />
            {create.error === null ? null : <Alert message={create.error} />}
        </FormGroup>
    );
}
