import type { ReactElement } from 'react';
import Card from '@/shared/ui/card/Card';
import Page from '@/shared/ui/page/Page';
import LoginForm from './LoginForm';

/** The sign-in page. */
export default function SignInPage(): ReactElement {
    return (
        <Page title="Sign in">
            <Card>
                <LoginForm />
            </Card>
        </Page>
    );
}
