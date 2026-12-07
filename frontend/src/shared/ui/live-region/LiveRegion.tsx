import type { ReactElement } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './LiveRegion.module.scss';

interface LiveRegionProps {
    /** The latest announcement; screen readers read each change politely. */
    readonly message: string;
}

/** A visually hidden polite status region for announcements the screen shows elsewhere. */
export default function LiveRegion({ message }: LiveRegionProps): ReactElement {
    return (
        <p role="status" className={cssClass(styles, 'root')}>
            {message}
        </p>
    );
}
