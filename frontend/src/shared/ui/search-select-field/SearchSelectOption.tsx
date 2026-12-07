import type { ReactElement } from 'react';
import { ListBoxItem } from 'react-aria-components';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './SearchSelectField.module.scss';

interface SearchSelectOptionProps {
    readonly id: string;
    /** The visible text, also used for filtering and shown on the button once chosen. */
    readonly text: string;
    /**
     * Read by screen readers after the text, but not shown (e.g. " (subcategory)"), so the
     * accessible name still starts with the visible text (WCAG 2.5.3 Label in Name).
     */
    readonly hiddenSuffix?: string;
    /** Indented below the option before it, e.g. a subcategory below its category. */
    readonly isNested?: boolean;
}

/** One option of a `SearchSelectField`. */
export default function SearchSelectOption({
    id,
    text,
    hiddenSuffix,
    isNested = false,
}: SearchSelectOptionProps): ReactElement {
    return (
        <ListBoxItem
            id={id}
            textValue={text}
            className={cssClass(styles, isNested ? 'nestedOption' : 'option')}
        >
            {text}
            {hiddenSuffix === undefined ? null : (
                <span className={cssClass(styles, 'hiddenSuffix')}>{hiddenSuffix}</span>
            )}
        </ListBoxItem>
    );
}
