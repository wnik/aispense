import type { ReactElement } from 'react';
import { useSelector } from 'react-redux';
import { Navigate, Outlet } from 'react-router';
import { HOME_PATH } from '@/app/routing/paths';
import { selectSessionStatus } from '@/features/users';
import PublicShell from '@/shared/ui/public-shell/PublicShell';

/**
 * Renders the signed-out routes (sign-in) and sends a signed-in user to the dashboard. It reads
 * no query parameter, so no link can redirect a user elsewhere after sign-in.
 */
export default function RequireSignedOut(): ReactElement {
    const sessionStatus = useSelector(selectSessionStatus);

    return sessionStatus === 'signedOut' ? (
        <PublicShell>
            <Outlet />
        </PublicShell>
    ) : (
        <Navigate to={HOME_PATH} replace />
    );
}
