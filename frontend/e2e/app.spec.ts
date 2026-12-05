import { expect, test, type Page } from '@playwright/test';
import {
    blockSessionCheck,
    delaySessionCheck,
    DESKTOP,
    EMAIL,
    fillSignInForm,
    heading,
    SESSION_CHECK_ROUTE,
    signIn,
    signInButton,
    signOut,
} from './helpers';

// The app shell end to end: routes, guards, the session check, history, not-found and titles.
const NOT_FOUND_PATH = '/no-such-page';

test.use({ viewport: DESKTOP });

/** Records, from the first paint on, whether any protected content was ever rendered. */
async function watchForProtectedContent(page: Page): Promise<() => Promise<boolean>> {
    await page.addInitScript((email) => {
        const seen = (): boolean =>
            document.querySelector('nav[aria-label="Main"]') !== null ||
            [...document.querySelectorAll('h1')].some((h1) => h1.textContent === 'Dashboard') ||
            document.body.textContent.includes(email);
        const record = (): void => {
            if (seen()) {
                document.documentElement.dataset['protectedContentSeen'] = 'yes';
            }
        };
        new MutationObserver(record).observe(document, { childList: true, subtree: true });
    }, EMAIL);
    return () =>
        page.evaluate(() => document.documentElement.dataset['protectedContentSeen'] === 'yes');
}

test.describe('app: session check', () => {
    test('a reload waits for the session check without leaving the URL', async ({ page }) => {
        await signIn(page);
        await delaySessionCheck(page);

        await page.reload();

        await expect(page.getByRole('status')).toHaveText('Checking your session…');
        await expect(page).toHaveURL('/');
        await expect(heading(page, 'Dashboard')).toHaveCount(0);
        await expect(signInButton(page)).toHaveCount(0);
        await expect(heading(page, 'Dashboard')).toBeFocused();
    });

    test('a signed-out visit waits for the session check, then goes to sign-in', async ({
        page,
    }) => {
        await delaySessionCheck(page);

        await page.goto('/');

        await expect(page.getByRole('status')).toHaveText('Checking your session…');
        await expect(page).toHaveURL('/');
        await expect(signInButton(page)).toHaveCount(0);
        await expect(heading(page, 'Sign in')).toBeFocused();
        await expect(page).toHaveURL('/login');
    });

    test('a failed session check offers a retry instead of signing out', async ({ page }) => {
        await signIn(page);
        await blockSessionCheck(page);

        await page.reload();

        await expect(heading(page, 'Connection problem')).toBeVisible();
        await expect(page.getByRole('alert')).toHaveText(
            "We couldn't check your session. Check your connection and try again.",
        );
        await expect(page).toHaveTitle('Connection problem – aispense');
        await expect(page).toHaveURL('/');
        await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);

        await page.unroute(SESSION_CHECK_ROUTE);
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(heading(page, 'Dashboard')).toBeVisible();
        await expect(page).toHaveURL('/');
    });

    test('without a session the check ends on sign-in, with no error', async ({ page }) => {
        await page.goto('/');

        await expect(heading(page, 'Sign in')).toBeVisible();
        await expect(page).toHaveURL('/login');
        await expect(page.getByRole('alert')).toHaveCount(0);
    });
});

test.describe('app: guards', () => {
    test('signed out, the dashboard is never rendered', async ({ page }) => {
        const protectedContentSeen = await watchForProtectedContent(page);

        await page.goto('/');

        await expect(heading(page, 'Sign in')).toBeVisible();
        await expect(page).toHaveURL('/login');
        expect(await protectedContentSeen()).toBe(false);
    });

    test('after sign-out, back shows no protected content', async ({ page }) => {
        // Sign-in and sign-out replace their history entry, so visit a page and come back by
        // link to leave real entries behind: [/, /no-such-page, / → /login].
        await signIn(page);
        await page.goto(NOT_FOUND_PATH);
        await page.getByRole('link', { name: 'Go to the dashboard' }).click();
        await expect(heading(page, 'Dashboard')).toBeVisible();
        await signOut(page);
        await expect(heading(page, 'Sign in')).toBeVisible();

        await page.goBack();
        await expect(heading(page, 'Page not found')).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
        await expect(page.getByText(EMAIL)).toHaveCount(0);
        await page.goBack();

        await expect(page).toHaveURL('/login');
        await expect(heading(page, 'Sign in')).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
        await expect(page.getByText(EMAIL)).toHaveCount(0);
        await expect(heading(page, 'Dashboard')).toHaveCount(0);
    });

    test('signed in, the sign-in page sends to the dashboard', async ({ page, baseURL }) => {
        await signIn(page);

        await page.goto('/login?redirect=https://example.com');

        await expect(heading(page, 'Dashboard')).toBeVisible();
        expect(page.url()).toBe(new URL('/', baseURL).href);
    });

    test('back right after sign-in shows no usable sign-in form', async ({ page }) => {
        await page.goto(NOT_FOUND_PATH);
        await page.getByRole('link', { name: 'Go to the dashboard' }).click();
        await expect(heading(page, 'Sign in')).toBeVisible();
        await fillSignInForm(page);
        await signInButton(page).click();
        await expect(heading(page, 'Dashboard')).toBeVisible();

        await page.goBack();

        await expect(heading(page, 'Page not found')).toBeVisible();
        await expect(signInButton(page)).toHaveCount(0);
        await page.goForward();
        await expect(heading(page, 'Dashboard')).toBeVisible();
    });
});

test.describe('app: URLs and history', () => {
    test('a deep link to sign-in works signed out', async ({ page }) => {
        await page.goto('/login');

        await expect(heading(page, 'Sign in')).toBeFocused();
        await expect(page).toHaveTitle('Sign in – aispense');
    });

    test('a deep link and a reload of the dashboard keep the URL', async ({ page }) => {
        await signIn(page);
        await page.goto('/');
        await expect(heading(page, 'Dashboard')).toBeFocused();

        await page.reload();

        await expect(page).toHaveURL('/');
        await expect(heading(page, 'Dashboard')).toBeFocused();
        await expect(page).toHaveTitle('Dashboard – aispense');
    });

    test('back and forward show the matching page, title and focus', async ({ page }) => {
        await signIn(page);
        await page.goto(NOT_FOUND_PATH);
        await expect(heading(page, 'Page not found')).toBeFocused();

        await page.goBack();
        await expect(page).toHaveURL('/');
        await expect(heading(page, 'Dashboard')).toBeFocused();
        await expect(page).toHaveTitle('Dashboard – aispense');

        await page.goForward();
        await expect(page).toHaveURL(NOT_FOUND_PATH);
        await expect(heading(page, 'Page not found')).toBeFocused();
        await expect(page).toHaveTitle('Page not found – aispense');
    });

    test('an unknown URL signed in shows not-found with a link to the dashboard', async ({
        page,
    }) => {
        await signIn(page);
        await page.goto(NOT_FOUND_PATH);

        await expect(heading(page, 'Page not found')).toBeVisible();
        await page.getByRole('link', { name: 'Go to the dashboard' }).click();

        await expect(page).toHaveURL('/');
        await expect(heading(page, 'Dashboard')).toBeFocused();
        await expect(page).toHaveTitle('Dashboard – aispense');
    });

    test('an unknown URL signed out shows not-found, and its link ends on sign-in', async ({
        page,
    }) => {
        const protectedContentSeen = await watchForProtectedContent(page);
        await page.goto(NOT_FOUND_PATH);

        await expect(heading(page, 'Page not found')).toBeVisible();
        await expect(page).toHaveTitle('Page not found – aispense');
        await page.getByRole('link', { name: 'Go to the dashboard' }).click();

        await expect(page).toHaveURL('/login');
        await expect(heading(page, 'Sign in')).toBeFocused();
        expect(await protectedContentSeen()).toBe(false);
    });
});
