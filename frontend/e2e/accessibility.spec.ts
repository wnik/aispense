import { expect, test, type Page } from '@playwright/test';
import {
    blockSessionCheck,
    delaySessionCheck,
    DESKTOP,
    expectNoWcagViolations,
    fillSignInForm,
    heading,
    MOBILE,
    openMobileMenu,
    openUserMenu,
    signIn,
    signInButton,
    signOut,
    throttleNetwork,
} from './helpers';

// WCAG 2.1 AA (axe) for every screen and state, in the light and in the dark theme. Each state
// is set up through the real app; a screenshot of it is attached to the report.

interface StateSetup {
    readonly name: string;
    readonly mobile?: boolean;
    /** Brings the page into the state; returns an undo for anything slowed down. */
    readonly arrange: (page: Page) => Promise<(() => Promise<void>) | undefined>;
}

const STATES: readonly StateSetup[] = [
    {
        name: 'sign-in',
        arrange: async (page) => {
            await page.goto('/login');
            await expect(heading(page, 'Sign in')).toBeFocused();
            return undefined;
        },
    },
    {
        name: 'sign-in error',
        arrange: async (page) => {
            await page.goto('/login');
            await fillSignInForm(page, 'wrong-password');
            await signInButton(page).click();
            await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
            return undefined;
        },
    },
    {
        name: 'sign-in loading',
        arrange: async (page) => {
            await page.goto('/login');
            await fillSignInForm(page);
            const restore = await throttleNetwork(page);
            await signInButton(page).click();
            await expect(page.getByRole('status')).toHaveText('Signing in…');
            return restore;
        },
    },
    {
        name: 'session-check loading',
        arrange: async (page) => {
            await delaySessionCheck(page);
            await page.goto('/');
            await expect(page.getByRole('status')).toHaveText('Checking your session…');
            return undefined;
        },
    },
    {
        name: 'session-check error',
        arrange: async (page) => {
            await signIn(page);
            await blockSessionCheck(page);
            await page.reload();
            await expect(heading(page, 'Connection problem')).toBeVisible();
            return undefined;
        },
    },
    {
        name: 'dashboard',
        arrange: async (page) => {
            await signIn(page);
            return undefined;
        },
    },
    {
        name: 'open mobile menu',
        mobile: true,
        arrange: async (page) => {
            await signIn(page);
            await openMobileMenu(page);
            return undefined;
        },
    },
    {
        name: 'open user menu',
        arrange: async (page) => {
            await signIn(page);
            await openUserMenu(page);
            return undefined;
        },
    },
    {
        name: 'sign-out error',
        arrange: async (page) => {
            await signIn(page);
            await page.context().setOffline(true);
            await signOut(page);
            await expect(page.getByRole('alert')).toHaveText(
                'Sign-out failed. You are still signed in. Try again.',
            );
            return async () => page.context().setOffline(false);
        },
    },
    {
        name: 'not-found',
        arrange: async (page) => {
            await page.goto('/no-such-page');
            await expect(heading(page, 'Page not found')).toBeFocused();
            return undefined;
        },
    },
];

for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`accessibility: ${colorScheme} theme`, () => {
        test.use({ colorScheme });

        for (const state of STATES) {
            test(`${state.name} meets WCAG 2.1 AA`, async ({ page }) => {
                await page.setViewportSize(state.mobile === true ? MOBILE : DESKTOP);

                const restore = await state.arrange(page);

                await expectNoWcagViolations(page);
                await test.info().attach(`${state.name} (${colorScheme})`, {
                    body: await page.screenshot(),
                    contentType: 'image/png',
                });
                await restore?.();
            });
        }
    });
}
