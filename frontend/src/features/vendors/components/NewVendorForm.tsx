import { useEffect, useState, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { vendorCreateRequested, vendorCreateReset } from '@/features/vendors/redux/actions';
import { selectVendorCreate } from '@/features/vendors/redux/selectors';
import { EMPTY_ADDRESS, type Address, type VendorDto } from '@/features/vendors/types';
import Alert from '@/shared/ui/alert/Alert';
import FormActions from '@/shared/ui/form/FormActions';
import { useFocusFirstInvalid } from '@/shared/ui/form/useFocusFirstInvalid';
import FormGroup from '@/shared/ui/form-group/FormGroup';
import TextField from '@/shared/ui/text-field/TextField';
import AddressFields from './AddressFields';

interface NewVendorFormProps {
    readonly initialName: string;
    readonly onAdded: (vendor: VendorDto) => void;
    readonly onCancel: () => void;
}

function hasAnyPart(address: Address): boolean {
    return Object.values(address).some((part) => part !== null);
}

/** Records a vendor (name, optional NIP checked by the server, optional address). */
export default function NewVendorForm({
    initialName,
    onAdded,
    onCancel,
}: NewVendorFormProps): ReactElement {
    const dispatch = useDispatch();
    const create = useSelector(selectVendorCreate);
    const [name, setName] = useState(initialName);
    const [taxId, setTaxId] = useState('');
    const [address, setAddress] = useState<Address>(EMPTY_ADDRESS);
    const groupRef = useFocusFirstInvalid<HTMLDivElement>(create.fieldErrors);
    useEffect(() => {
        if (create.created !== null) {
            onAdded(create.created);
            dispatch(vendorCreateReset());
        }
    }, [create.created, onAdded, dispatch]);
    const save = (): void => {
        const vendor = { name, taxId: taxId === '' ? null : taxId };
        dispatch(
            vendorCreateRequested({ ...vendor, address: hasAnyPart(address) ? address : null }),
        );
    };
    const actions = (
        <FormActions
            saveLabel="Save vendor"
            isSaving={create.status === 'loading'}
            onSave={save}
            onCancel={onCancel}
        />
    );
    return (
        <FormGroup title="New vendor" ref={groupRef} actions={actions}>
            <TextField
                label="Vendor name"
                value={name}
                onChange={setName}
                maxLength={200}
                errorMessage={create.fieldErrors['name'] ?? null}
            />
            <TextField
                label="Tax ID (NIP)"
                value={taxId}
                onChange={setTaxId}
                maxLength={32}
                description="Optional. A Polish NIP is checked."
                errorMessage={create.fieldErrors['taxId'] ?? null}
            />
            <AddressFields
                legend="Registered address"
                value={address}
                onChange={setAddress}
                fieldErrors={create.fieldErrors}
                errorPath="address"
            />
            {create.error === null ? null : <Alert message={create.error} />}
        </FormGroup>
    );
}
