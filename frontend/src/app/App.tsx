import { useEffect, useRef, type ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { LoginForm, logoutRequested, selectUsers, type User } from '@/features/users';

interface SignedInProps {
    readonly user: User | null;
    readonly onLogout: () => void;
}

function SignedIn({ user, onLogout }: SignedInProps): ReactElement {
    return (
        <>
            <p>Signed in as {user?.email}</p>
            <button type="button" onClick={onLogout}>
                Log out
            </button>
        </>
    );
}

export default function App(): ReactElement {
    const dispatch = useDispatch();
    const { sessionStatus, currentUser } = useSelector(selectUsers);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const previousStatus = useRef(sessionStatus);

    // Signing in or out replaces the view: move focus to its heading (WCAG 2.4.3).
    // The start-up session check is not a user action, so it leaves focus alone.
    useEffect(() => {
        const previous = previousStatus.current;
        previousStatus.current = sessionStatus;
        if (previous !== 'checking' && previous !== sessionStatus) {
            headingRef.current?.focus();
        }
    }, [sessionStatus]);

    return (
        <main className="container">
            <h1 ref={headingRef} tabIndex={-1}>
                AI Expense
            </h1>
            {sessionStatus === 'checking' ? <p role="status">Loading…</p> : null}
            {sessionStatus === 'signedIn' ? (
                <SignedIn
                    user={currentUser}
                    onLogout={() => {
                        dispatch(logoutRequested());
                    }}
                />
            ) : null}
            {sessionStatus === 'signedOut' ? <LoginForm /> : null}
        </main>
    );
}
