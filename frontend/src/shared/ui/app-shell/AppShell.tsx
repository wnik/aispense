import type { ReactElement, ReactNode } from 'react';
import Brand from '@/shared/ui/brand/Brand';
import { MAIN_CONTENT_ID } from '@/shared/ui/skip-link/mainContentId';
import SkipLink from '@/shared/ui/skip-link/SkipLink';
import { cssClass } from '@/shared/ui/styles/cssClass';
import styles from './AppShell.module.scss';
import MenuDrawer from './MenuDrawer';

interface AppShellProps {
    /** The navigation, rendered in the desktop sidebar and in the mobile drawer (with `close`). */
    readonly navigation: (close?: () => void) => ReactNode;
    /** The account control at the end of the banner. */
    readonly account: ReactNode;
    readonly children: ReactNode;
    /** An optional region kept visible at the bottom on every page (e.g. background progress). */
    readonly status?: ReactNode;
}

/**
 * The signed-in layout: skip link, banner (menu button, brand, account), the sidebar from md up
 * or the drawer below it, and the main landmark. It names no destination: the caller passes them.
 */
export default function AppShell({
    navigation,
    account,
    children,
    status,
}: AppShellProps): ReactElement {
    return (
        <div className={cssClass(styles, 'root')}>
            <SkipLink />
            <header className={cssClass(styles, 'banner')}>
                <MenuDrawer navigation={navigation} />
                <Brand />
                <div className={cssClass(styles, 'account')}>{account}</div>
            </header>
            <div className={cssClass(styles, 'sidebar')}>{navigation()}</div>
            <main id={MAIN_CONTENT_ID} tabIndex={-1} className={cssClass(styles, 'main')}>
                <div className={cssClass(styles, 'content')}>{children}</div>
            </main>
            <div className={cssClass(styles, 'status')}>{status}</div>
        </div>
    );
}
