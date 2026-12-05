import type { ReactElement, ReactNode } from 'react';
import Brand from '@/shared/ui/brand/Brand';
import { MAIN_CONTENT_ID } from '@/shared/ui/skip-link/mainContentId';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './PublicShell.module.scss';

interface PublicShellProps {
    readonly children: ReactNode;
}

/** The frame of pages outside the signed-in area: a banner with the brand and a centred column. */
export default function PublicShell({ children }: PublicShellProps): ReactElement {
    return (
        <div className={cssClass(styles, 'root')}>
            <header className={cssClass(styles, 'banner')}>
                <Brand />
            </header>
            <main id={MAIN_CONTENT_ID} tabIndex={-1} className={cssClass(styles, 'main')}>
                {children}
            </main>
        </div>
    );
}
