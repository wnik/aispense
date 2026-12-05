import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import AppRoutes from '@/app/routing/AppRoutes';
import { createAppStore } from '@/app/store';
import { PUBLIC_PATHS, sessionCheckRequested, sessionEnded } from '@/features/users';
import { connectSession } from '@/shared/api/client';
import '@/shared/ui/styles/global.scss';

// Composition root: the only place that wires the app, features and shared code together.
const store = createAppStore();

connectSession({
    onUnauthorized: () => {
        store.dispatch(sessionEnded());
    },
    publicPaths: PUBLIC_PATHS,
});
// The JWT cookie is HttpOnly: ask the backend whether the browser still has a session.
store.dispatch(sessionCheckRequested());

const root = document.getElementById('root');
if (!root) {
    throw new Error('Missing #root element');
}

createRoot(root).render(
    <StrictMode>
        <Provider store={store}>
            <AppRoutes />
        </Provider>
    </StrictMode>,
);
