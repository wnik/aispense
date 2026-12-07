import { useId, type ReactElement, type ReactNode, type Ref } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './FormGroup.module.scss';

interface FormGroupProps {
    readonly title: string;
    readonly children: ReactNode;
    /** The buttons at the end of the group. */
    readonly actions?: ReactNode;
    readonly ref?: Ref<HTMLDivElement>;
}

/** A titled group of fields inside a larger form (role="group", named by its heading). */
export default function FormGroup({ title, children, actions, ref }: FormGroupProps): ReactElement {
    const titleId = useId();
    return (
        <div role="group" aria-labelledby={titleId} className={cssClass(styles, 'root')} ref={ref}>
            <h3 id={titleId} className={cssClass(styles, 'title')}>
                {title}
            </h3>
            {children}
            {actions === undefined ? null : (
                <div className={cssClass(styles, 'actions')}>{actions}</div>
            )}
        </div>
    );
}
