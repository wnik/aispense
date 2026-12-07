import type { ReactElement } from 'react';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './DocumentDetail.module.scss';

interface RowActionsProps {
    /**
     * The row as screen readers hear it in the buttons' names, e.g. "item 2". The names start with
     * the visible text ("Move up item 2") so voice control users can say what they see.
     */
    readonly name: string;
    readonly onRemove: () => void;
    /** Reordering, for rows whose order matters; absent for rows that only can be removed. */
    readonly order?: { isFirst: boolean; isLast: boolean; onMove: (step: -1 | 1) => void };
}

/** The buttons of an editable row: move up, move down (when ordered) and remove. */
export default function RowActions({ name, onRemove, order }: RowActionsProps): ReactElement {
    return (
        <div className={cssClass(styles, 'actions')}>
            {order === undefined ? null : (
                <>
                    <Button
                        variant="ghost"
                        isDisabled={order.isFirst}
                        onPress={() => {
                            order.onMove(-1);
                        }}
                        accessibleName={`Move up ${name}`}
                    >
                        Move up
                    </Button>
                    <Button
                        variant="ghost"
                        isDisabled={order.isLast}
                        onPress={() => {
                            order.onMove(1);
                        }}
                        accessibleName={`Move down ${name}`}
                    >
                        Move down
                    </Button>
                </>
            )}
            <Button variant="ghost" onPress={onRemove} accessibleName={`Remove ${name}`}>
                Remove
            </Button>
        </div>
    );
}
