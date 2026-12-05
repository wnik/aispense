import { Receipt } from 'lucide-react';
import type { ReactElement } from 'react';
import EmptyState from '@/shared/ui/empty-state/EmptyState';
import Page from '@/shared/ui/page/Page';

/** The signed-in home. It has no data yet, so it welcomes the user. */
export default function DashboardPage(): ReactElement {
    return (
        <Page title="Dashboard">
            <EmptyState
                icon={Receipt}
                title="Welcome to AI Expense"
                text="This is your dashboard. Your expenses and insights will appear here."
            />
        </Page>
    );
}
