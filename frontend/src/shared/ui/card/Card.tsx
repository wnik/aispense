import type { ReactElement, ReactNode } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './Card.module.scss';

interface CardProps {
    readonly children: ReactNode;
}

/** A raised surface that groups related content. */
export default function Card({ children }: CardProps): ReactElement {
    return <div className={cssClass(styles, 'root')}>{children}</div>;
}
