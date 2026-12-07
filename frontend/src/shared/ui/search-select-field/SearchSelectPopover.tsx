import type { ReactElement, ReactNode } from 'react';
import {
    Autocomplete,
    Input,
    ListBox,
    Popover,
    SearchField,
    useFilter,
} from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './SearchSelectField.module.scss';

/** The text typed into the search field, when the caller searches with it. */
export interface SelectSearch {
    readonly inputValue: string;
    readonly onInputChange: (value: string) => void;
}

interface SearchSelectPopoverProps {
    readonly label: string;
    /** Omitted: the options are filtered in memory by their text. */
    readonly search: SelectSearch | undefined;
    readonly searchStatus: string | undefined;
    readonly emptyText: string;
    readonly children: ReactNode;
}

/**
 * Moves focus into the search field once the list opens, as in a modal dialog; called once,
 * because the function never changes.
 */
function focusOnOpen(input: HTMLInputElement | null): void {
    input?.focus();
}

/** The open list of a `SearchSelectField`: a search field, the search state and the options. */
export default function SearchSelectPopover({
    label,
    search,
    searchStatus,
    emptyText,
    children,
}: SearchSelectPopoverProps): ReactElement {
    const { contains } = useFilter({ sensitivity: 'base' });
    return (
        <Popover className={cssClass(styles, 'popover')} placement="bottom start">
            <Autocomplete {...(search ?? { filter: contains })}>
                <SearchField className={cssClass(styles, 'search')} aria-label={`Search ${label}`}>
                    <Input ref={focusOnOpen} className={cssClass(styles, 'searchInput')} />
                </SearchField>
                {searchStatus === undefined ? null : (
                    <p className={cssClass(styles, 'status')} role="status">
                        {searchStatus}
                    </p>
                )}
                <ListBox
                    className={cssClass(styles, 'list')}
                    renderEmptyState={() => (
                        <p className={cssClass(styles, 'empty')}>{emptyText}</p>
                    )}
                >
                    {children}
                </ListBox>
            </Autocomplete>
        </Popover>
    );
}
