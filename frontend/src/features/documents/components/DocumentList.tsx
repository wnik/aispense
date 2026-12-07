import { type ReactElement, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { GridList, GridListItem, ListLayout, Virtualizer } from 'react-aria-components';
import type { DocumentSummaryDto } from '@/features/documents/types';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentList.module.scss';
import DocumentListItem from './DocumentListItem';

/** One object for every render: new layout options would make the virtualiser lay out again. */
const LAYOUT_OPTIONS = { estimatedRowSize: 96, gap: 8 };

interface DocumentListProps {
    readonly entries: readonly DocumentSummaryDto[];
}

/**
 * Keeps keyboard focus in the list when a fresh layout replaces the focused row: without it
 * focus would fall back to the page body and a keyboard user would lose their place.
 */
function useFocusKeptAcrossLayouts(
    layoutKey: string | undefined,
): RefObject<HTMLDivElement | null> {
    const wrapper = useRef<HTMLDivElement>(null);
    const hadFocus = useRef(false);

    useEffect(() => {
        const element = wrapper.current;
        if (element === null) {
            return undefined;
        }
        const onFocusIn = (): void => {
            hadFocus.current = true;
        };
        const onFocusOut = (event: FocusEvent): void => {
            // A blur without a new target is the row leaving the DOM: the list keeps the focus.
            if (event.relatedTarget instanceof Node) {
                hadFocus.current = element.contains(event.relatedTarget);
            }
        };
        element.addEventListener('focusin', onFocusIn);
        element.addEventListener('focusout', onFocusOut);
        return () => {
            element.removeEventListener('focusin', onFocusIn);
            element.removeEventListener('focusout', onFocusOut);
        };
    }, []);

    useLayoutEffect(() => {
        if (hadFocus.current && document.activeElement === document.body) {
            wrapper.current?.querySelector<HTMLElement>('[role="grid"]')?.focus();
        }
    }, [layoutKey]);

    return wrapper;
}

/**
 * The loaded documents as a grid list (arrow keys move between rows, into a row's link and
 * back). Virtualised: only the rows in view are in the DOM however many pages are loaded.
 *
 * A new newest document (a refresh after uploads) starts a fresh layout: the list layout keeps
 * rows above the scrolled view as estimated space, and when the list is replaced while scrolled
 * down it never rendered the new first rows there. The fresh layout starts at the top.
 */
export default function DocumentList({ entries }: DocumentListProps): ReactElement {
    const layoutKey = entries[0]?.id;
    const wrapper = useFocusKeptAcrossLayouts(layoutKey);

    return (
        <div ref={wrapper}>
            <Virtualizer key={layoutKey} layout={ListLayout} layoutOptions={LAYOUT_OPTIONS}>
                <GridList
                    aria-label="Documents"
                    items={entries}
                    className={cssClass(styles, 'root')}
                >
                    {(entry) => (
                        <GridListItem
                            id={entry.id}
                            textValue={entry.fileName}
                            className={cssClass(styles, 'row')}
                        >
                            <DocumentListItem entry={entry} />
                        </GridListItem>
                    )}
                </GridList>
            </Virtualizer>
        </div>
    );
}
