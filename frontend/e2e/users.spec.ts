import { expect, test } from '@playwright/test';
import {
    countRequests,
    DESKTOP,
    EMAIL,
    expectNoWcagViolations,
    fillSignInForm,
    heading,
    MOBILE,
    openUserMenu,
    PASSWORD,
    SESSION_COOKIE,
    sessionCookie,
    signIn,
    signInButton,
    signOut,
    storedItems,
    throttleNetwork,
} from './helpers';

// The users module end to end: sign-in, user menu, sign-out and the session cookie.
const LOGIN_CHECK = '/api/login_check';
const LOGOUT = '/api/logout';

test.use({ viewport: DESKTOP });

test.describe('users: sign-in', () => {
    test('the sign-in form has labelled, required fields and meets WCAG 2.1 AA', async ({
        page,
    }) => {
        await page.goto('/login');

        const email = page.getByLabel('Email');
        const password = page.getByLabel('Password');
        await expect(email).toHaveAttribute('required', '');
        await expect(email).toHaveAttribute('autocomplete', 'email');
        await expect(password).toHaveAttribute('required', '');
        await expect(password).toHaveAttribute('autocomplete', 'current-password');
        await expect(page).toHaveTitle('Sign in – AI Expense');
        await expectNoWcagViolations(page);
    });

    test('Enter signs in with one request and lands on the dashboard', async ({ page }) => {
        const logins = countRequests(page, 'POST', LOGIN_CHECK);
        await page.goto('/login');
        await fillSignInForm(page);

        await page.getByLabel('Password').press('Enter');

        await expect(page).toHaveURL('/');
        await expect(heading(page, 'Dashboard')).toBeFocused();
        expect(logins()).toBe(1);
    });

    test('empty or malformed input is not sent', async ({ page }) => {
        const logins = countRequests(page, 'POST', LOGIN_CHECK);
        await page.goto('/login');
        const email = page.getByLabel('Email');

        await signInButton(page).click();
        await expect(email).toBeFocused();
        expect(await email.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);

        await email.fill('not-an-email');
        await page.getByLabel('Password').fill(PASSWORD);
        await signInButton(page).click();

        expect(await email.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
        await expect(page).toHaveURL('/login');
        expect(logins()).toBe(0);
    });

    test('while signing in the button is disabled, progress is announced and repeats are ignored', async ({
        page,
    }) => {
        const logins = countRequests(page, 'POST', LOGIN_CHECK);
        await page.goto('/login');
        await fillSignInForm(page);
        const restore = await throttleNetwork(page);

        await signInButton(page).click();

        const pending = page.getByRole('button', { name: 'Signing in…' });
        await expect(pending).toBeDisabled();
        await expect(page.getByRole('status')).toHaveText('Signing in…');
        await page.getByLabel('Password').press('Enter');
        await restore();
        await expect(heading(page, 'Dashboard')).toBeVisible();
        expect(logins()).toBe(1);
    });

    test('a wrong password is announced, sets no session and can be corrected', async ({
        page,
        context,
    }) => {
        await page.goto('/login');
        await fillSignInForm(page, 'wrong password');
        await signInButton(page).click();

        await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
        await expect(page).toHaveURL('/login');
        expect(await sessionCookie(context)).toBeUndefined();
        await expect(page.getByLabel('Email')).toBeEnabled();
        await expect(page.getByLabel('Password')).toBeEnabled();
        await expect(signInButton(page)).toBeEnabled();

        await page.getByLabel('Password').fill(PASSWORD);
        await signInButton(page).click();
        await expect(heading(page, 'Dashboard')).toBeVisible();
    });

    test('an unreachable server is announced and a retry works once back online', async ({
        page,
        context,
    }) => {
        await page.goto('/login');
        await fillSignInForm(page);
        await context.setOffline(true);

        await signInButton(page).click();

        await expect(page.getByRole('alert')).toHaveText(
            'Cannot reach the server. Check your connection and try again.',
        );
        await expect(page).toHaveURL('/login');
        await context.setOffline(false);
        await signInButton(page).click();
        await expect(heading(page, 'Dashboard')).toBeVisible();
    });

    test('a redirect parameter never leaves the app', async ({ page, baseURL }) => {
        await page.goto('/login?redirect=https://example.com');
        await fillSignInForm(page);
        await signInButton(page).click();

        await expect(heading(page, 'Dashboard')).toBeVisible();
        expect(page.url()).toBe(new URL('/', baseURL).href);
    });
});

test.describe('users: session cookie', () => {
    test('the token stays in an HttpOnly cookie, out of JavaScript, URL and storage', async ({
        page,
        context,
    }) => {
        await signIn(page);

        expect(await sessionCookie(context)).toMatchObject({
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            path: '/',
        });
        expect(await page.evaluate(() => document.cookie)).not.toContain(SESSION_COOKIE);
        const cookie = await sessionCookie(context);
        expect(page.url()).not.toContain(cookie?.value ?? SESSION_COOKIE);
        expect(await storedItems(page)).toBe(0);
    });

    test('the session survives a reload', async ({ page }) => {
        await signIn(page);

        await page.reload();

        await expect(heading(page, 'Dashboard')).toBeFocused();
    });

    test('every request goes to the app origin', async ({ page, baseURL }) => {
        const origins = new Set<string>();
        page.on('request', (request) => {
            if (!request.url().startsWith('data:')) {
                origins.add(new URL(request.url()).origin);
            }
        });

        await signIn(page);
        await signOut(page);
        await expect(heading(page, 'Sign in')).toBeVisible();

        expect([...origins]).toEqual([new URL(baseURL ?? page.url()).origin]);
    });

    test('the API refuses requests without a session', async ({ request }) => {
        const response = await request.get('/api/me');

        expect(response.status()).toBe(401);
        expect(await response.json()).toMatchObject({ code: 401 });
    });
});

test.describe('users: user menu and sign-out', () => {
    for (const [name, viewport] of [
        ['desktop', DESKTOP],
        ['mobile', MOBILE],
    ] as const) {
        test(`the user menu shows the user and signs out (${name})`, async ({ page, context }) => {
            await page.setViewportSize(viewport);
            const logouts = countRequests(page, 'POST', LOGOUT);
            await signIn(page);

            const menu = await openUserMenu(page);
            await expect(menu).toContainText(`Signed in as ${EMAIL}`);
            await menu.getByRole('button', { name: 'Sign out' }).click();

            await expect(page).toHaveURL('/login');
            await expect(heading(page, 'Sign in')).toBeFocused();
            expect(await sessionCookie(context)).toBeUndefined();
            expect(logouts()).toBe(1);
            await page.reload();
            await expect(page).toHaveURL('/login');
            await expect(heading(page, 'Sign in')).toBeVisible();
        });
    }

    test('signing out twice while pending sends one request and announces progress', async ({
        page,
    }) => {
        const logouts = countRequests(page, 'POST', LOGOUT);
        await signIn(page);
        const menu = await openUserMenu(page);
        const restore = await throttleNetwork(page);

        const button = menu.getByRole('button', { name: 'Sign out' });
        await button.click();
        await expect(menu.getByRole('status')).toHaveText('Signing out…');
        await expect(button).toBeDisabled();
        await button.click({ force: true });
        await restore();

        await expect(heading(page, 'Sign in')).toBeVisible();
        expect(logouts()).toBe(1);
    });

    test('a failed sign-out keeps the user signed in, and a retry signs out', async ({
        page,
        context,
    }) => {
        await signIn(page);
        const menu = await openUserMenu(page);
        await context.setOffline(true);

        await menu.getByRole('button', { name: 'Sign out' }).click();

        await expect(menu.getByRole('alert')).toHaveText(
            'Sign-out failed. You are still signed in. Try again.',
        );
        await expect(page).toHaveURL('/');
        expect(await sessionCookie(context)).toBeDefined();
        await expectNoWcagViolations(page);

        await context.setOffline(false);
        await menu.getByRole('button', { name: 'Sign out' }).click();
        await expect(page).toHaveURL('/login');
        expect(await sessionCookie(context)).toBeUndefined();
    });

    test('signing out after the session ended elsewhere leads to sign-in without an error', async ({
        page,
        context,
    }) => {
        await signIn(page);
        await context.clearCookies();

        await signOut(page);

        await expect(heading(page, 'Sign in')).toBeVisible();
        await expect(page.getByRole('alert')).toHaveCount(0);
    });

    test('a reload after the session ended leads to sign-in', async ({ page, context }) => {
        await signIn(page);
        await context.clearCookies();

        await page.reload();

        await expect(page).toHaveURL('/login');
        await expect(heading(page, 'Sign in')).toBeFocused();
    });
});
