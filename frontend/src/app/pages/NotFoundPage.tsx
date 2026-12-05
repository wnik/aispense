import type { ReactElement } from 'react';
import { HOME_PATH } from '@/app/routing/paths';
import Page from '@/shared/ui/page/Page';
import TextLink from '@/shared/ui/text-link/TextLink';

/** Shown for an address the app does not know, signed in or not. */
export default function NotFoundPage(): ReactElement {
    return (
        <Page title="Page not found">
            <p>The page you are looking for does not exist.</p>
            <p>
                <TextLink to={HOME_PATH}>Go to the dashboard</TextLink>
            </p>
        </Page>
    );
}
