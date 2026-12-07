import { useMemo, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { CategoryPicker } from '@/features/categories';
import { detailsSubmitted } from '@/features/documents/redux/actions';
import { sectionView, selectCurrencies, selectEditor } from '@/features/documents/redux/selectors';
import { DEFAULT_CURRENCY, type DetailsInput, type DocumentDto } from '@/features/documents/types';
import { VendorPicker, type VendorChoice } from '@/features/vendors';
import { todayIso } from '@/shared/lib/date';
import { useDraft } from '@/shared/lib/useDraft';
import SelectField, { type SelectOption } from '@/shared/ui/select-field/SelectField';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextField from '@/shared/ui/text-field/TextField';
import styles from './DocumentDetail.module.scss';
import SectionForm from './SectionForm';

interface DetailsFormProps {
    readonly document: DocumentDto;
}

interface DetailsDraft {
    amount: string;
    currency: string;
    expenseDate: string;
    vendor: VendorChoice | null;
    categoryId: string | null;
}

/** The currencies the server knows, plus the document's own if the list lacks it. */
function useCurrencyOptions(current: string): readonly SelectOption[] {
    const currencies = useSelector(selectCurrencies);
    return useMemo(() => {
        const codes = currencies.map((currency) => currency.code);
        const all = codes.includes(current) ? codes : [current, ...codes];
        return all.map((code) => ({ value: code, label: code }));
    }, [currencies, current]);
}

function amountOf(
    document: DocumentDto,
): Pick<DetailsDraft, 'amount' | 'currency' | 'expenseDate'> {
    return {
        amount: document.amount ?? '',
        currency: document.currency ?? DEFAULT_CURRENCY,
        expenseDate: document.expenseDate ?? '',
    };
}

function draftOf(document: DocumentDto): DetailsDraft {
    const { vendor, category } = document;
    return {
        ...amountOf(document),
        vendor: vendor === null ? null : { id: vendor.id, name: vendor.name },
        categoryId: category === null ? null : category.id,
    };
}

/** An unset vendor or category is sent as '' so the server reports it as missing. */
function toInput({ vendor, categoryId, ...amount }: DetailsDraft): DetailsInput {
    return { ...amount, vendorId: vendor?.id ?? '', categoryId: categoryId ?? '' };
}

/** The required details that make a draft an expense (FR-14); the server checks them. */
export default function DetailsForm({ document }: DetailsFormProps): ReactElement {
    const dispatch = useDispatch();
    const view = sectionView(useSelector(selectEditor), 'details');
    const errors = view.fieldErrors;
    const { draft, setField } = useDraft(() => draftOf(document));
    const currencyOptions = useCurrencyOptions(draft.currency);
    return (
        <SectionForm
            title="Expense details"
            view={view}
            saveLabel="Save details"
            savedText="Details saved."
            onSubmit={() => dispatch(detailsSubmitted({ id: document.id, input: toInput(draft) }))}
        >
            <div className={cssClass(styles, 'fields')}>
                <TextField
                    label="Total amount"
                    value={draft.amount}
                    onChange={setField('amount')}
                    inputMode="decimal"
                    isRequired
                    description="For example 12.50; at most as many decimals as the currency has."
                    errorMessage={errors['amount'] ?? null}
                />
                <SelectField
                    label="Currency"
                    value={draft.currency}
                    onChange={setField('currency')}
                    options={currencyOptions}
                    errorMessage={errors['currency'] ?? null}
                />
                <TextField
                    label="Expense date"
                    type="date"
                    value={draft.expenseDate}
                    onChange={setField('expenseDate')}
                    max={todayIso()}
                    isRequired
                    errorMessage={errors['expenseDate'] ?? null}
                />
            </div>
            <VendorPicker
                value={draft.vendor}
                onChange={setField('vendor')}
                errorMessage={errors['vendorId'] ?? null}
            />
            <CategoryPicker
                label="Category"
                value={draft.categoryId}
                onChange={setField('categoryId')}
                errorMessage={errors['categoryId'] ?? null}
                isRequired
                allowsCreate
            />
        </SectionForm>
    );
}
