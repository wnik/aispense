import { FileText, LayoutDashboard } from 'lucide-react';
import type { ComponentType } from 'react';
import DashboardPage from '@/app/pages/DashboardPage';
import DocumentsPage from '@/app/pages/DocumentsPage';
import { HOME_PATH } from '@/app/routing/paths';
import { DOCUMENTS_PATH } from '@/features/documents';
import type { NavItem } from '@/shared/ui/nav-list/navItem';

/** A signed-in destination: its route, its navigation entry and the page it renders. */
export interface AppPage extends NavItem {
    readonly Page: ComponentType;
}

/**
 * The only list of signed-in destinations: it drives both the routes and the navigation.
 * Adding a page = one page component + one entry here.
 */
export const APP_PAGES: readonly AppPage[] = [
    { to: HOME_PATH, label: 'Dashboard', icon: LayoutDashboard, Page: DashboardPage },
    { to: DOCUMENTS_PATH, label: 'Documents', icon: FileText, Page: DocumentsPage },
];
