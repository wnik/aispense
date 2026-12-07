import type { ReactElement } from 'react';
import type { Buyer } from '@/features/documents/types';
import { AddressFields, EMPTY_ADDRESS } from '@/features/vendors';
import FormGroup from '@/shared/ui/form-group/FormGroup';
import TextField from '@/shared/ui/text-field/TextField';

interface BuyerFieldsProps {
    readonly value: Buyer;
    readonly onChange: (buyer: Buyer) => void;
    readonly fieldErrors: Readonly<Record<string, string>>;
}

/** The buyer printed on an invoice: name, tax ID and address, all optional. */
export default function BuyerFields({
    value,
    onChange,
    fieldErrors,
}: BuyerFieldsProps): ReactElement {
    return (
        <FormGroup title="Buyer (invoices)">
            <TextField
                label="Buyer name"
                value={value.name}
                onChange={(name) => {
                    onChange({ ...value, name });
                }}
                maxLength={200}
                errorMessage={fieldErrors['buyer.name'] ?? null}
            />
            <TextField
                label="Buyer tax ID"
                value={value.taxId ?? ''}
                onChange={(taxId) => {
                    onChange({ ...value, taxId: taxId === '' ? null : taxId });
                }}
                maxLength={32}
                errorMessage={fieldErrors['buyer.taxId'] ?? null}
            />
            <AddressFields
                legend="Buyer address"
                value={value.address ?? EMPTY_ADDRESS}
                onChange={(address) => {
                    onChange({ ...value, address });
                }}
                fieldErrors={fieldErrors}
                errorPath="buyer.address"
            />
        </FormGroup>
    );
}
