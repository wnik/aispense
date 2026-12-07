import type { ReactElement } from 'react';
import type { Address } from '@/features/vendors/types';
import { cssClass } from '@/shared/ui/styles/cssClass';
import TextField from '@/shared/ui/text-field/TextField';
import styles from './VendorPicker.module.scss';

const PARTS: readonly { key: keyof Address; label: string; maxLength: number }[] = [
    { key: 'street', label: 'Street', maxLength: 200 },
    { key: 'postalCode', label: 'Postal code', maxLength: 16 },
    { key: 'city', label: 'City', maxLength: 100 },
    { key: 'country', label: 'Country code (e.g. PL)', maxLength: 2 },
];

interface AddressFieldsProps {
    readonly legend: string;
    readonly value: Address;
    readonly onChange: (address: Address) => void;
    readonly fieldErrors: Readonly<Record<string, string>>;
    /** The API path of this address in violations, e.g. `placeOfPurchase` or `buyer.address`. */
    readonly errorPath: string;
}

/** The four optional parts of an address in a named group; an empty part is sent as null. */
export default function AddressFields({
    legend,
    value,
    onChange,
    fieldErrors,
    errorPath,
}: AddressFieldsProps): ReactElement {
    return (
        <fieldset className={cssClass(styles, 'fieldset')}>
            <legend className={cssClass(styles, 'legend')}>{legend}</legend>
            {PARTS.map(({ key, label, maxLength }) => (
                <TextField
                    key={key}
                    label={label}
                    value={value[key] ?? ''}
                    onChange={(text) => {
                        onChange({ ...value, [key]: text === '' ? null : text });
                    }}
                    maxLength={maxLength}
                    errorMessage={fieldErrors[`${errorPath}.${key}`] ?? null}
                />
            ))}
        </fieldset>
    );
}
