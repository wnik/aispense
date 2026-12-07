import type { ReactElement } from 'react';
import { isVatRate, VAT_RATE_LABELS, type VatLineDto } from '@/features/documents/types';
import FormGroup from '@/shared/ui/form-group/FormGroup';
import SelectField from '@/shared/ui/select-field/SelectField';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextField from '@/shared/ui/text-field/TextField';
import styles from './DocumentDetail.module.scss';
import RowActions from './RowActions';

interface VatLineFieldsProps {
    readonly line: VatLineDto;
    readonly index: number;
    readonly fieldErrors: Readonly<Record<string, string>>;
    readonly onChange: (line: VatLineDto) => void;
    readonly onRemove: () => void;
}

const RATE_OPTIONS = Object.entries(VAT_RATE_LABELS).map(([value, label]) => ({ value, label }));

const AMOUNT_FIELDS = [
    { key: 'net', label: 'Net' },
    { key: 'vat', label: 'VAT' },
    { key: 'gross', label: 'Gross' },
] as const;

/** One row of the VAT breakdown: the rate with its net, VAT and gross amounts. */
export default function VatLineFields({
    line,
    index,
    fieldErrors,
    onChange,
    onRemove,
}: VatLineFieldsProps): ReactElement {
    const number = String(index + 1);
    const error = (field: string): string | null =>
        fieldErrors[`vatLines[${String(index)}].${field}`] ?? null;
    const remove = <RowActions name={`VAT line ${number}`} onRemove={onRemove} />;
    return (
        <FormGroup title={`VAT line ${number}`} actions={remove}>
            <div className={cssClass(styles, 'fields')}>
                <SelectField
                    label="Rate"
                    value={line.rate}
                    onChange={(value) => {
                        if (isVatRate(value)) {
                            onChange({ ...line, rate: value });
                        }
                    }}
                    options={RATE_OPTIONS}
                    errorMessage={error('rate')}
                />
                {AMOUNT_FIELDS.map(({ key, label }) => (
                    <TextField
                        key={key}
                        label={label}
                        inputMode="decimal"
                        value={line[key]}
                        onChange={(text) => {
                            onChange({ ...line, [key]: text });
                        }}
                        errorMessage={error(key)}
                    />
                ))}
            </div>
        </FormGroup>
    );
}
