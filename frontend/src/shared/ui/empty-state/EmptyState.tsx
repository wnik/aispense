import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './EmptyState.module.scss';

interface EmptyStateProps {
    readonly icon: LucideIcon;
    readonly title: string;
    readonly text: string;
    /** An optional next step below the text, such as "Show all documents". */
    readonly action?: ReactNode;
}

/** What a page shows while it has no data yet: a decorative icon, a heading and a short text. */
export default function EmptyState({
    icon: Icon,
    title,
    text,
    action,
}: EmptyStateProps): ReactElement {
    return (
        <section className={cssClass(styles, 'root')}>
            <Icon aria-hidden="true" />
            <h2 className={cssClass(styles, 'title')}>{title}</h2>
            <p className={cssClass(styles, 'text')}>{text}</p>
            {action}
        </section>
    );
}
