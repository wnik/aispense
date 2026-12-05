import type { ReactElement } from 'react';
import { useSelector } from 'react-redux';
import { Navigate, Outlet } from 'react-router';
import { SIGN_IN_PATH } from '@/app/routing/paths';
import { selectSessionStatus } from '@/features/users';

/** Renders the protected routes for a signed-in user and sends everyone else to sign-in. */
export default function RequireSignedIn(): ReactElement {
    const sessionStatus = useSelector(selectSessionStatus);

    return sessionStatus === 'signedIn' ? <Outlet /> : <Navigate to={SIGN_IN_PATH} replace />;
}
