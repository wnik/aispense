import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import type { ReactElement } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './StatusBadge.module.scss';

export type StatusTone = 'attention' | 'done' | 'neutral';

const ICONS = { attention: CircleAlert, done: CircleCheck, neutral: Clock } as const;

interface StatusBadgeProps {
    readonly label: string;
    readonly tone: StatusTone;
}

/** A status as text with an icon, so it never relies on colour alone. */
export default function StatusBadge({ label, tone }: StatusBadgeProps): ReactElement {
    const Icon = ICONS[tone];
    return (
        <span className={cssClass(styles, 'root')} data-tone={tone}>
            <Icon aria-hidden="true" />
            {label}
        </span>
    );
}
