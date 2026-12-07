import type { ReactElement } from 'react';
import { CategoryPicker } from '@/features/categories';
import {
    isUnitOfMeasure,
    isVatRate,
    UNIT_LABELS,
    VAT_RATE_LABELS,
    type ItemInput,
} from '@/features/documents/types';
import FormGroup from '@/shared/ui/form-group/FormGroup';
import SelectField from '@/shared/ui/select-field/SelectField';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextField from '@/shared/ui/text-field/TextField';
import styles from './DocumentDetail.module.scss';
import RowActions from './RowActions';

interface ItemFieldsProps {
    readonly item: ItemInput;
    readonly index: number;
    readonly count: number;
    readonly fieldErrors: Readonly<Record<string, string>>;
    /** Label of the document's category, used by an item without its own. */
    readonly documentCategory: string;
    readonly onChange: (item: ItemInput) => void;
    readonly onMove: (step: -1 | 1) => void;
    readonly onRemove: () => void;
}

const UNIT_OPTIONS = [
    { value: '', label: 'None' },
    ...Object.entries(UNIT_LABELS).map(([value, label]) => ({ value, label })),
];

const VAT_RATE_OPTIONS = [
    { value: '', label: 'Not set' },
    ...Object.entries(VAT_RATE_LABELS).map(([value, label]) => ({ value, label })),
];

const AMOUNT_FIELDS = [
    { key: 'quantity', label: 'Quantity' },
    { key: 'unitPrice', label: 'Unit price' },
    { key: 'discount', label: 'Discount' },
    { key: 'lineTotal', label: 'Line total' },
] as const;

/** A setter per field that reports the whole changed item. */
function fieldSetter(item: ItemInput, onChange: (item: ItemInput) => void) {
    return <K extends keyof ItemInput>(key: K) =>
        (value: ItemInput[K]): void => {
            onChange({ ...item, [key]: value });
        };
}

/** One line item: what was bought, how much, and its optional unit, VAT rate and category. */
export default function ItemFields(props: ItemFieldsProps): ReactElement {
    const { item, index, fieldErrors } = props;
    const number = String(index + 1);
    const error = (field: string): string | null =>
        fieldErrors[`items[${String(index)}].${field}`] ?? null;
    const set = fieldSetter(item, props.onChange);
    const order = { isFirst: index === 0, isLast: index === props.count - 1, onMove: props.onMove };
    const actions = <RowActions name={`item ${number}`} onRemove={props.onRemove} order={order} />;
    return (
        <FormGroup title={`Item ${number}`} actions={actions}>
            <TextField
                label="Description"
                value={item.description}
                onChange={set('description')}
                maxLength={200}
                errorMessage={error('description')}
            />
            <div className={cssClass(styles, 'fields')}>
                {AMOUNT_FIELDS.map(({ key, label }) => (
                    <TextField
                        key={key}
                        label={label}
                        inputMode="decimal"
                        value={item[key]}
                        onChange={set(key)}
                        errorMessage={error(key)}
                    />
                ))}
                <SelectField
                    label="Unit"
                    value={item.unit ?? ''}
                    onChange={(value) => {
                        set('unit')(isUnitOfMeasure(value) ? value : null);
                    }}
                    options={UNIT_OPTIONS}
                    errorMessage={error('unit')}
                />
                <SelectField
                    label="VAT rate"
                    value={item.vatRate ?? ''}
                    onChange={(value) => {
                        set('vatRate')(isVatRate(value) ? value : null);
                    }}
                    options={VAT_RATE_OPTIONS}
                    errorMessage={error('vatRate')}
                />
            </div>
            <CategoryPicker
                label="Item category"
                value={item.categoryId}
                onChange={set('categoryId')}
                description={`Empty: the document's category (${props.documentCategory}).`}
                errorMessage={error('categoryId')}
            />
        </FormGroup>
    );
}
