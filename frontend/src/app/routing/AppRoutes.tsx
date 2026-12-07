import type { ReactElement } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import AppLayout from '@/app/layout/AppLayout';
import { APP_PAGES } from '@/app/navigation/appPages';
import DocumentPage from '@/app/pages/DocumentPage';
import NotFoundPage from '@/app/pages/NotFoundPage';
import { SIGN_IN_PATH } from '@/app/routing/paths';
import RequireSignedIn from '@/app/routing/RequireSignedIn';
import RequireSignedOut from '@/app/routing/RequireSignedOut';
import { DOCUMENTS_PATH } from '@/features/documents';
import { SessionGate, SignInPage } from '@/features/users';
import PublicShell from '@/shared/ui/public-shell/PublicShell';

/** The client-side routes. They render only once the session check has answered. */
export default function AppRoutes(): ReactElement {
    return (
        <BrowserRouter>
            <SessionGate>
                <Routes>
                    <Route element={<RequireSignedOut />}>
                        <Route path={SIGN_IN_PATH} element={<SignInPage />} />
                    </Route>
                    <Route element={<RequireSignedIn />}>
                        <Route element={<AppLayout />}>
                            {APP_PAGES.map(({ to, Page }) => (
                                <Route key={to} path={to} element={<Page />} />
                            ))}
                            <Route path={`${DOCUMENTS_PATH}/:id`} element={<DocumentPage />} />
                        </Route>
                    </Route>
                    <Route
                        path="*"
                        element={
                            <PublicShell>
                                <NotFoundPage />
                            </PublicShell>
                        }
                    />
                </Routes>
            </SessionGate>
        </BrowserRouter>
    );
}
