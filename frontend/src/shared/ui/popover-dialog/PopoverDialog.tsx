import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Dialog, DialogTrigger, Popover } from 'react-aria-components';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './PopoverDialog.module.scss';

interface PopoverDialogProps {
    readonly triggerLabel: string;
    readonly triggerIcon: LucideIcon;
    readonly children: ReactNode;
}

/**
 * A button that opens a small dialog next to it. The trigger exposes aria-expanded; Escape or a
 * click outside closes the dialog and focus returns to the trigger.
 */
export default function PopoverDialog({
    triggerLabel,
    triggerIcon,
    children,
}: PopoverDialogProps): ReactElement {
    return (
        <DialogTrigger>
            <Button variant="ghost" icon={triggerIcon}>
                {triggerLabel}
            </Button>
            <Popover placement="bottom end" className={cssClass(styles, 'popover')}>
                <Dialog aria-label={triggerLabel} className={cssClass(styles, 'dialog')}>
                    {children}
                </Dialog>
            </Popover>
        </DialogTrigger>
    );
}
