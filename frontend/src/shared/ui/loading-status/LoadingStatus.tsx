import type { ReactElement } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './LoadingStatus.module.scss';

interface LoadingStatusProps {
    readonly message: string;
}

/** A progress message announced politely (role="status") with a decorative spinner. */
export default function LoadingStatus({ message }: LoadingStatusProps): ReactElement {
    return (
        <div role="status" className={cssClass(styles, 'root')}>
            <span aria-hidden="true" className={cssClass(styles, 'spinner')} />
            {message}
        </div>
    );
}
