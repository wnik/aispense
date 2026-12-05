import { CircleAlert } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './Alert.module.scss';

interface AlertProps {
    readonly message: string;
    /** An optional control after the message, such as "Try again". */
    readonly action?: ReactNode;
}

/** An error message announced by screen readers (role="alert"). */
export default function Alert({ message, action }: AlertProps): ReactElement {
    return (
        <div className={cssClass(styles, 'root')}>
            <CircleAlert aria-hidden="true" />
            <p role="alert" className={cssClass(styles, 'message')}>
                {message}
            </p>
            {action}
        </div>
    );
}
