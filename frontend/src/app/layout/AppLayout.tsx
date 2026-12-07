import type { ReactElement, ReactNode } from 'react';
import { Outlet } from 'react-router';
import { APP_PAGES } from '@/app/navigation/appPages';
import { UploadPanel } from '@/features/uploads';
import { UserMenu } from '@/features/users';
import AppShell from '@/shared/ui/app-shell/AppShell';
import NavList from '@/shared/ui/nav-list/NavList';

function renderNavigation(close?: () => void): ReactNode {
    return <NavList items={APP_PAGES} onNavigate={close} />;
}

/** The signed-in layout: the app shell with the app's destinations and the account menu. */
export default function AppLayout(): ReactElement {
    return (
        <AppShell navigation={renderNavigation} account={<UserMenu />} status={<UploadPanel />}>
            <Outlet />
        </AppShell>
    );
}
