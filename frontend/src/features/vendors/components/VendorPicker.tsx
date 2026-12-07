import { useMemo, useState, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { vendorQueryChanged } from '@/features/vendors/redux/actions';
import { selectVendors } from '@/features/vendors/redux/selectors';
import type { VendorChoice, VendorDto } from '@/features/vendors/types';
import SearchSelectField from '@/shared/ui/search-select-field/SearchSelectField';
import SearchSelectOption from '@/shared/ui/search-select-field/SearchSelectOption';
import { cssClass } from '@/shared/ui/styles/cssClass';
import VendorAdder from './VendorAdder';
import styles from './VendorPicker.module.scss';

interface VendorPickerProps {
    readonly value: VendorChoice | null;
    readonly onChange: (vendor: VendorChoice | null) => void;
    readonly errorMessage?: string | null | undefined;
}

function vendorText(vendor: VendorDto): string {
    return vendor.taxId === null ? vendor.name : `${vendor.name} (NIP ${vendor.taxId})`;
}

/** The options: the search results, plus the chosen vendor when the results do not hold it. */
function useVendorOptions(value: VendorChoice | null): VendorDto[] {
    const { results } = useSelector(selectVendors);
    return useMemo(
        () =>
            value === null || results.some(({ id }) => id === value.id)
                ? results
                : [{ ...value, taxId: null }, ...results],
        [results, value],
    );
}

/** Search the user's vendors as you type (debounced and cancelled in the saga) or add one. */
export default function VendorPicker({
    value,
    onChange,
    errorMessage,
}: VendorPickerProps): ReactElement {
    const dispatch = useDispatch();
    const { status, error } = useSelector(selectVendors);
    const options = useVendorOptions(value);
    const [query, setQuery] = useState('');
    // Escape empties the search field before it closes the list, so the last text typed is
    // kept to suggest it as the new vendor's name.
    const [typedName, setTypedName] = useState('');
    const search = useMemo(
        () => ({
            inputValue: query,
            onInputChange: (text: string) => {
                setQuery(text);
                if (text !== '') {
                    setTypedName(text);
                }
                dispatch(vendorQueryChanged(text));
            },
        }),
        [query, dispatch],
    );
    return (
        <div className={cssClass(styles, 'root')}>
            <SearchSelectField
                label="Vendor"
                placeholder="Choose a vendor"
                search={search}
                searchStatus={status === 'loading' ? 'Searching…' : (error ?? undefined)}
                selectedKey={value?.id ?? null}
                onSelectionChange={(id) => {
                    const found = options.find((vendor) => vendor.id === id);
                    onChange(found === undefined ? null : { id: found.id, name: found.name });
                }}
                emptyText={query === '' ? 'Type to search your vendors.' : 'No vendor matches.'}
                errorMessage={errorMessage}
                isRequired
            >
                {options.map((vendor) => (
                    <SearchSelectOption key={vendor.id} id={vendor.id} text={vendorText(vendor)} />
                ))}
            </SearchSelectField>
            <VendorAdder
                initialName={typedName}
                onAdded={(vendor) => {
                    onChange({ id: vendor.id, name: vendor.name });
                }}
            />
        </div>
    );
}
