import { ChevronDown } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Button, Label, Select, SelectValue, type Key } from 'react-aria-components';
import FieldMessages from '@/shared/ui/field-messages/FieldMessages';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './SearchSelectField.module.scss';
import SearchSelectPopover, { type SelectSearch } from './SearchSelectPopover';

interface SearchSelectFieldProps {
    readonly label: string;
    /** Shown on the button while nothing is chosen. */
    readonly placeholder: string;
    /** The search text, when the caller searches with it (omitted: options filter in memory). */
    readonly search?: SelectSearch;
    /** A state of the search shown above the options, e.g. "Searching…" or an error. */
    readonly searchStatus?: string | undefined;
    readonly selectedKey: string | null;
    readonly onSelectionChange: (key: string | null) => void;
    /** The options: `SearchSelectOption`s. */
    readonly children: ReactNode;
    /** Shown in the open list when no option matches. */
    readonly emptyText: string;
    readonly description?: string | undefined;
    /** The server's message for this field; shown below and tied to the button. */
    readonly errorMessage?: string | null | undefined;
    readonly isRequired?: boolean | undefined;
}

/**
 * A labelled select whose list opens in a modal popover with a search field: typing filters the
 * options, arrow keys move through them, Enter chooses one, Escape empties the search and then
 * closes the list. While the list is open the rest of the page is inert; focus returns to the
 * button when it closes.
 */
export default function SearchSelectField({
    label,
    placeholder,
    search,
    searchStatus,
    selectedKey,
    onSelectionChange,
    children,
    emptyText,
    description,
    errorMessage = null,
    isRequired = false,
}: SearchSelectFieldProps): ReactElement {
    const isInvalid = errorMessage !== null;
    return (
        <Select
            className={cssClass(styles, 'root')}
            value={selectedKey}
            onChange={(key: Key | null) => {
                onSelectionChange(key === null ? null : String(key));
            }}
            allowsEmptyCollection
            isRequired={isRequired}
            isInvalid={isInvalid}
            validationBehavior="aria"
        >
            <Label className={cssClass(styles, 'label')}>{label}</Label>
            {/* data-invalid lets the form move focus to this field when the server refuses it. */}
            <Button className={cssClass(styles, 'trigger')} data-invalid={isInvalid || undefined}>
                <SelectValue className={cssClass(styles, 'value')}>
                    {({ isPlaceholder, selectedText }) =>
                        isPlaceholder ? placeholder : selectedText
                    }
                </SelectValue>
                <ChevronDown aria-hidden="true" />
            </Button>
            <FieldMessages description={description} errorMessage={errorMessage} />
            <SearchSelectPopover
                label={label}
                search={search}
                searchStatus={searchStatus}
                emptyText={emptyText}
            >
                {children}
            </SearchSelectPopover>
        </Select>
    );
}
