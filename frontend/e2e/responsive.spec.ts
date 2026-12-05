import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    DESKTOP,
    EMAIL,
    expectNoHorizontalScroll,
    fillSignInForm,
    heading,
    MOBILE,
    NARROW,
    openMobileMenu,
    openUserMenu,
    signIn,
    signInButton,
} from './helpers';

// From 320px to desktop: no horizontal scrolling, every control reachable, long emails wrap.
const CONTROL_ROLES = ['button', 'link', 'textbox'] as const;

/** Screen-reader-only controls (React Aria's "Dismiss", the skip link until focused) are not drawn. */
async function isDrawn(control: Locator): Promise<boolean> {
    return control.evaluate((element) => {
        for (let node: Element | null = element; node !== null; node = node.parentElement) {
            const box = node.getBoundingClientRect();
            if (box.width <= 1 || box.height <= 1 || box.bottom <= 0) {
                return false;
            }
        }
        return true;
    });
}

/** Every control drawn in the current state can be scrolled into view. */
async function expectControlsReachable(page: Page): Promise<void> {
    for (const role of CONTROL_ROLES) {
        for (const control of await page.getByRole(role).all()) {
            if (await isDrawn(control)) {
                await control.scrollIntoViewIfNeeded();
                await expect(control).toBeInViewport();
            }
        }
    }
}

async function expectFitsAndReachable(page: Page, small: boolean): Promise<void> {
    await expectNoHorizontalScroll(page);
    if (small) {
        await expectControlsReachable(page);
    }
}

for (const [name, viewport] of [
    ['320px', NARROW],
    ['360px', MOBILE],
    ['1280px', DESKTOP],
] as const) {
    const small = viewport.width < DESKTOP.width;

    test.describe(`responsive: ${name}`, () => {
        test.use({ viewport });

        test('sign-in, with and without an error, fits the width', async ({ page }) => {
            await page.goto('/login');
            await expect(heading(page, 'Sign in')).toBeVisible();
            await expectFitsAndReachable(page, small);

            await fillSignInForm(page, 'wrong-password');
            await signInButton(page).click();
            await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
            await expectFitsAndReachable(page, small);
        });

        test('the dashboard and its menus fit the width, and sign-out works', async ({ page }) => {
            await signIn(page);
            await expectFitsAndReachable(page, small);

            if (small) {
                const drawer = await openMobileMenu(page);
                await expectFitsAndReachable(page, small);
                await page.keyboard.press('Escape');
                await expect(drawer).toHaveCount(0);
            }

            const menu = await openUserMenu(page);
            await expectFitsAndReachable(page, small);
            await menu.getByRole('button', { name: 'Sign out' }).click();
            await expect(page).toHaveURL('/login');
        });

        test('not-found fits the width', async ({ page }) => {
            await page.goto('/no-such-page');
            await expect(heading(page, 'Page not found')).toBeVisible();
            await expectFitsAndReachable(page, small);
        });
    });
}

for (const [name, viewport] of [
    ['320px', NARROW],
    ['360px', MOBILE],
] as const) {
    test.describe(`responsive: long email at ${name}`, () => {
        test.use({ viewport });

        test('a 120-character email wraps and stays in the accessibility tree', async ({
            page,
        }) => {
            const longEmail = `${'a'.repeat(108)}@example.com`;
            expect(longEmail).toHaveLength(120);
            await signIn(page);
            const menu = await openUserMenu(page);
            await menu.getByText(EMAIL, { exact: true }).evaluate((element, email) => {
                element.replaceChildren(email);
            }, longEmail);

            await expectNoHorizontalScroll(page);
            expect(await menu.ariaSnapshot()).toContain(longEmail);
            await expect(menu.getByRole('button', { name: 'Sign out' })).toBeInViewport();
        });
    });
}
