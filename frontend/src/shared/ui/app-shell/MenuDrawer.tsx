import { Menu, X } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Dialog, DialogTrigger, Modal, ModalOverlay } from 'react-aria-components';
import Brand from '@/shared/ui/brand/Brand';
import Button from '@/shared/ui/button/Button';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './MenuDrawer.module.scss';

interface MenuDrawerProps {
    /** The drawer content; `close` closes the drawer, e.g. after a destination was chosen. */
    readonly navigation: (close: () => void) => ReactNode;
}

/**
 * The mobile navigation: a "Menu" button (aria-expanded) that opens a modal drawer. Escape, the
 * close button or the backdrop close it, and focus returns to the button. Hidden from md up.
 */
export default function MenuDrawer({ navigation }: MenuDrawerProps): ReactElement {
    return (
        <div className={cssClass(styles, 'root')}>
            <DialogTrigger>
                <Button variant="ghost" icon={Menu}>
                    Menu
                </Button>
                <ModalOverlay isDismissable className={cssClass(styles, 'overlay')}>
                    <Modal className={cssClass(styles, 'drawer')}>
                        <Dialog aria-label="Menu" className={cssClass(styles, 'dialog')}>
                            {({ close }) => (
                                <>
                                    <div className={cssClass(styles, 'header')}>
                                        <Brand />
                                        <Button variant="ghost" icon={X} onPress={close}>
                                            Close
                                        </Button>
                                    </div>
                                    {navigation(close)}
                                </>
                            )}
                        </Dialog>
                    </Modal>
                </ModalOverlay>
            </DialogTrigger>
        </div>
    );
}
