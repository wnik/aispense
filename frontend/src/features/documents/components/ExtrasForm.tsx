import type { ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { extrasSubmitted } from '@/features/documents/redux/actions';
import { sectionView, selectEditor } from '@/features/documents/redux/selectors';
import {
    isPaymentMethod,
    PAYMENT_METHOD_LABELS,
    type BillingPeriod,
    type Buyer,
    type DocumentDto,
    type ExtrasInput,
} from '@/features/documents/types';
import { AddressFields, EMPTY_ADDRESS, type Address } from '@/features/vendors';
import { blankToNull } from '@/shared/lib/text';
import { useDraft } from '@/shared/lib/useDraft';
import SelectField from '@/shared/ui/select-field/SelectField';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextField from '@/shared/ui/text-field/TextField';
import BuyerFields from './BuyerFields';
import styles from './DocumentDetail.module.scss';
import SectionForm from './SectionForm';

interface ExtrasFormProps {
    readonly document: DocumentDto;
}

interface ExtrasDraft {
    documentNumber: string;
    issueDate: string;
    saleDate: string;
    dueDate: string;
    periodFrom: string;
    periodTo: string;
    /** A payment method, or '' for "Not set". */
    paymentMethod: string;
    placeOfPurchase: Address;
    buyer: Buyer;
}

type DateKey = 'issueDate' | 'saleDate' | 'dueDate' | 'periodFrom' | 'periodTo';

const DATE_FIELDS: readonly { key: DateKey; label: string; errorKey: string }[] = [
    { key: 'issueDate', label: 'Issue date', errorKey: 'issueDate' },
    { key: 'saleDate', label: 'Sale date', errorKey: 'saleDate' },
    { key: 'dueDate', label: 'Payment due date', errorKey: 'dueDate' },
    { key: 'periodFrom', label: 'Billing period from', errorKey: 'billingPeriod.from' },
    { key: 'periodTo', label: 'Billing period to', errorKey: 'billingPeriod.to' },
];

const PAYMENT_OPTIONS = [
    { value: '', label: 'Not set' },
    ...Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label })),
];

const NO_BUYER: Buyer = { name: '', taxId: null, address: null };

function text(value: string | null): string {
    return value ?? '';
}

function addressOrNull(address: Address | null): Address | null {
    return address !== null && Object.values(address).some((part) => part !== null)
        ? address
        : null;
}

function draftOf(document: DocumentDto): ExtrasDraft {
    const period: BillingPeriod | null = document.billingPeriod;
    return {
        documentNumber: text(document.documentNumber),
        issueDate: text(document.issueDate),
        saleDate: text(document.saleDate),
        dueDate: text(document.dueDate),
        periodFrom: period === null ? '' : period.from,
        periodTo: period === null ? '' : period.to,
        paymentMethod: document.paymentMethod ?? '',
        placeOfPurchase: document.placeOfPurchase ?? EMPTY_ADDRESS,
        buyer: document.buyer ?? NO_BUYER,
    };
}

function buyerOrNull(buyer: Buyer): Buyer | null {
    const address = addressOrNull(buyer.address);
    const isEmpty = buyer.name === '' && buyer.taxId === null && address === null;
    return isEmpty ? null : { ...buyer, address };
}

/** The merge patch of the optional data: an empty field or group is sent as null (cleared). */
function toInput(draft: ExtrasDraft): ExtrasInput {
    const { periodFrom: from, periodTo: to } = draft;
    return {
        documentNumber: blankToNull(draft.documentNumber),
        issueDate: blankToNull(draft.issueDate),
        saleDate: blankToNull(draft.saleDate),
        dueDate: blankToNull(draft.dueDate),
        billingPeriod: from === '' && to === '' ? null : { from, to },
        paymentMethod: isPaymentMethod(draft.paymentMethod) ? draft.paymentMethod : null,
        placeOfPurchase: addressOrNull(draft.placeOfPurchase),
        buyer: buyerOrNull(draft.buyer),
    };
}

/** The optional data of a document (number, dates, payment, places, buyer), collapsed at first. */
export default function ExtrasForm({ document }: ExtrasFormProps): ReactElement {
    const dispatch = useDispatch();
    const view = sectionView(useSelector(selectEditor), 'extras');
    const errors = view.fieldErrors;
    const { draft, setField } = useDraft(() => draftOf(document));
    const submit = (): void => {
        dispatch(extrasSubmitted({ id: document.id, input: toInput(draft) }));
    };
    return (
        <details className={cssClass(styles, 'row')}>
            <summary>More details (optional)</summary>
            <SectionForm
                title="More details"
                view={view}
                saveLabel="Save more details"
                savedText="More details saved."
                onSubmit={submit}
            >
                <div className={cssClass(styles, 'fields')}>
                    <TextField
                        label="Document number"
                        value={draft.documentNumber}
                        onChange={setField('documentNumber')}
                        maxLength={64}
                        errorMessage={errors['documentNumber'] ?? null}
                    />
                    {DATE_FIELDS.map(({ key, label, errorKey }) => (
                        <TextField
                            key={key}
                            label={label}
                            type="date"
                            value={draft[key]}
                            onChange={setField(key)}
                            errorMessage={errors[errorKey] ?? null}
                        />
                    ))}
                    <SelectField
                        label="Payment method"
                        value={draft.paymentMethod}
                        onChange={setField('paymentMethod')}
                        options={PAYMENT_OPTIONS}
                        errorMessage={errors['paymentMethod'] ?? null}
                    />
                </div>
                <AddressFields
                    legend="Place of purchase"
                    value={draft.placeOfPurchase}
                    onChange={setField('placeOfPurchase')}
                    fieldErrors={errors}
                    errorPath="placeOfPurchase"
                />
                <BuyerFields
                    value={draft.buyer}
                    onChange={setField('buyer')}
                    fieldErrors={errors}
                />
            </SectionForm>
        </details>
    );
}
