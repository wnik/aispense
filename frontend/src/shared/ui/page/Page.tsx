import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { cssClass } from '@/shared/ui/styles/cssClass';
import { APP_NAME } from './appName';
import styles from './Page.module.scss';

interface PageProps {
    readonly title: string;
    readonly children: ReactNode;
}

/**
 * A view: sets the document title and moves focus to its level-1 heading when it appears, so a
 * screen reader announces every view change (WCAG 2.4.2, 2.4.3).
 */
export default function Page({ title, children }: PageProps): ReactElement {
    const headingRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => {
        document.title = `${title} – ${APP_NAME}`;
        headingRef.current?.focus();
    }, [title]);

    return (
        <div className={cssClass(styles, 'root')}>
            <h1 ref={headingRef} tabIndex={-1} className={cssClass(styles, 'title')}>
                {title}
            </h1>
            {children}
        </div>
    );
}
