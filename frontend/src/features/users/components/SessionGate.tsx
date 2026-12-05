import type { ReactElement } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { sessionCheckRequested } from '@/features/users/redux/actions';
import { selectUsers } from '@/features/users/redux/selectors';
import Alert from '@/shared/ui/alert/Alert';
import Button from '@/shared/ui/button/Button';
import Card from '@/shared/ui/card/Card';
import LoadingStatus from '@/shared/ui/loading-status/LoadingStatus';
import Page from '@/shared/ui/page/Page';
import PublicShell from '@/shared/ui/public-shell/PublicShell';

interface SessionGateProps {
    readonly children: ReactElement;
}

/**
 * Holds the routes back until the session check has answered, so a deep link or reload keeps its
 * URL and no guard redirects too early. A failed check is an error with a retry, not a sign-out.
 */
export default function SessionGate({ children }: SessionGateProps): ReactElement {
    const dispatch = useDispatch();
    const { sessionStatus, sessionError } = useSelector(selectUsers);

    switch (sessionStatus) {
        case 'checking':
            return (
                <PublicShell>
                    <LoadingStatus message="Checking your session…" />
                </PublicShell>
            );
        case 'checkFailed':
            return (
                <PublicShell>
                    <Page title="Connection problem">
                        <Card>
                            <Alert
                                message={sessionError ?? ''}
                                action={
                                    <Button
                                        variant="secondary"
                                        onPress={() => dispatch(sessionCheckRequested())}
                                    >
                                        Try again
                                    </Button>
                                }
                            />
                        </Card>
                    </Page>
                </PublicShell>
            );
        case 'signedIn':
        case 'signedOut':
            return children;
    }
}
