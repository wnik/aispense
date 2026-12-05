import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// The users module end to end: the real browser, app, API and database. The user is created
// by docker-compose.e2e.yml with bin/console app:users:create.
const EMAIL = process.env['E2E_USER_EMAIL'] ?? 'e2e@example.com';
const PASSWORD = process.env['E2E_USER_PASSWORD'] ?? 'e2e-password-123';
const SESSION_COOKIE = '__Host-jwt';
const WCAG_21_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function signIn(page: Page, password = PASSWORD): Promise<void> {
    await page.goto('/');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
}

async function sessionCookie(context: BrowserContext) {
    return (await context.cookies()).find((cookie) => cookie.name === SESSION_COOKIE);
}

async function expectNoWcagViolations(page: Page): Promise<void> {
    const results = await new AxeBuilder({ page }).withTags(WCAG_21_AA).analyze();
    expect(results.violations).toEqual([]);
}

test.describe('users: sign-in and session', () => {
    test('the sign-in form meets WCAG 2.1 AA', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

        await expectNoWcagViolations(page);
    });

    test('a wrong password is announced and sets no session', async ({ page, context }) => {
        await signIn(page, 'wrong password');

        await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
        expect(await sessionCookie(context)).toBeUndefined();
    });

    test('signing in shows the user and keeps the token away from JavaScript', async ({
        page,
        context,
    }) => {
        await signIn(page);

        await expect(page.getByText(`Signed in as ${EMAIL}`)).toBeVisible();
        await expect(page.getByRole('heading', { name: 'AI Expense' })).toBeFocused();
        expect(await sessionCookie(context)).toMatchObject({
            httpOnly: true,
            secure: true,
            sameSite: 'Strict',
            path: '/',
        });
        expect(await page.evaluate(() => document.cookie)).not.toContain(SESSION_COOKIE);
        expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
        await expectNoWcagViolations(page);
    });

    test('the session survives a reload', async ({ page }) => {
        await signIn(page);
        await expect(page.getByText(`Signed in as ${EMAIL}`)).toBeVisible();

        await page.reload();

        await expect(page.getByText(`Signed in as ${EMAIL}`)).toBeVisible();
    });

    test('logging out ends the session for good', async ({ page, context }) => {
        await signIn(page);
        await page.getByRole('button', { name: 'Log out' }).click();

        await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
        expect(await sessionCookie(context)).toBeUndefined();
        await page.reload();
        await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    });

    test('the API refuses requests without a session', async ({ request }) => {
        const response = await request.get('/api/me');

        expect(response.status()).toBe(401);
        expect(await response.json()).toMatchObject({ code: 401 });
    });
});
