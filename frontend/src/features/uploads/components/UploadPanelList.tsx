import { type ReactElement } from 'react';
import { GridList, GridListItem } from 'react-aria-components';
import { type UploadItem } from '@/features/uploads/types';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './UploadPanel.module.scss';
import UploadPanelRow from './UploadPanelRow';

interface UploadPanelListProps {
    readonly id: string;
    readonly rows: readonly UploadItem[];
    readonly hiddenCount: number;
    readonly onRetry: (id: string) => void;
}

/** The bounded list of file rows; a grid list makes every row focusable, so the scroll box works by keyboard. */
export default function UploadPanelList({
    id,
    rows,
    hiddenCount,
    onRetry,
}: UploadPanelListProps): ReactElement {
    return (
        <>
            <GridList
                id={id}
                aria-label="Files in this upload"
                items={rows}
                className={cssClass(styles, 'rows')}
            >
                {(item) => (
                    <GridListItem
                        id={item.id}
                        textValue={item.fileName}
                        className={cssClass(styles, 'row')}
                    >
                        <UploadPanelRow item={item} onRetry={onRetry} />
                    </GridListItem>
                )}
            </GridList>
            {hiddenCount > 0 ? (
                <p className={cssClass(styles, 'more')}>{`${String(hiddenCount)} more files`}</p>
            ) : null}
        </>
    );
}
