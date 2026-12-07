import type { ReactElement } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import Alert from '@/shared/ui/alert/Alert';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './ConfirmDialog.module.scss';

interface ConfirmDialogProps {
    readonly isOpen: boolean;
    readonly title: string;
    readonly message: string;
    readonly confirmLabel: string;
    readonly isPending: boolean;
    readonly error: string | null;
    readonly onConfirm: () => void;
    readonly onCancel: () => void;
}

/**
 * A modal confirmation of a destructive action (role="alertdialog"): focus is trapped inside,
 * Escape cancels, and focus returns to the control that opened it.
 */
export default function ConfirmDialog({
    isOpen,
    title,
    message,
    confirmLabel,
    isPending,
    error,
    onConfirm,
    onCancel,
}: ConfirmDialogProps): ReactElement {
    return (
        <ModalOverlay
            isOpen={isOpen}
            isDismissable={!isPending}
            onOpenChange={(open) => {
                if (!open) {
                    onCancel();
                }
            }}
            className={cssClass(styles, 'overlay')}
        >
            <Modal className={cssClass(styles, 'modal')}>
                <Dialog role="alertdialog" className={cssClass(styles, 'dialog')}>
                    <Heading slot="title" className={cssClass(styles, 'title')}>
                        {title}
                    </Heading>
                    <p>{message}</p>
                    {error === null ? null : <Alert message={error} />}
                    <div className={cssClass(styles, 'actions')}>
                        <Button variant="secondary" onPress={onCancel} isDisabled={isPending}>
                            Cancel
                        </Button>
                        <Button variant="danger" onPress={onConfirm} isDisabled={isPending}>
                            {confirmLabel}
                        </Button>
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
