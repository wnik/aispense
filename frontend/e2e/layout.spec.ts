import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    DESKTOP,
    focusDocumentStart,
    heading,
    menuButton,
    MOBILE,
    openMobileMenu,
    openUserMenu,
    resolvedToken,
    signIn,
} from './helpers';

// The signed-in layout: sidebar and mobile menu, current page, landmarks, skip link, dashboard.
const WELCOME_TEXT = 'This is your dashboard. Your expenses and insights will appear here.';

function mainNavigation(page: Page): Locator {
    return page.getByRole('navigation', { name: 'Main' });
}

/** The Dashboard link is marked as the current page and drawn in the primary colour. */
async function expectCurrentDashboardLink(page: Page, navigation: Locator): Promise<void> {
    const link = navigation.getByRole('link', { name: 'Dashboard' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    const primary = await resolvedToken(page, '--color-primary', 'color');
    await expect(link).toHaveCSS('color', primary);
}

/** The navigation offers exactly Dashboard and Documents, and no links to future pages. */
async function expectBuiltDestinations(page: Page, navigation: Locator): Promise<void> {
    await expect(navigation.getByRole('link')).toHaveCount(2);
    await expect(navigation.getByRole('link', { name: 'Dashboard' })).toBeVisible();
    await expect(navigation.getByRole('link', { name: 'Documents' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Insights/ })).toHaveCount(0);
}

test.describe('layout: desktop', () => {
    test.use({ viewport: DESKTOP });

    test('the navigation is a sidebar beside the main content, without a menu button', async ({
        page,
    }) => {
        await signIn(page);

        const navigation = mainNavigation(page);
        await expect(navigation).toBeVisible();
        await expect(menuButton(page)).toBeHidden();
        const navigationBox = await navigation.boundingBox();
        const mainBox = await page.getByRole('main').boundingBox();
        expect(navigationBox).not.toBeNull();
        expect(mainBox).not.toBeNull();
        expect((navigationBox?.x ?? 0) + (navigationBox?.width ?? 0)).toBeLessThanOrEqual(
            mainBox?.x ?? 0,
        );
    });

    test('the sidebar marks the current page and links to the dashboard and documents', async ({
        page,
    }) => {
        await signIn(page);

        await expectCurrentDashboardLink(page, mainNavigation(page));
        await expectBuiltDestinations(page, mainNavigation(page));
    });

    test('the dashboard welcomes the user and offers no action yet', async ({ page }) => {
        await signIn(page);

        await expect(page).toHaveURL('/');
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        await expect(page.getByText('Welcome to aispense')).toBeVisible();
        await expect(page.getByText(WELCOME_TEXT)).toBeVisible();
        const main = page.getByRole('main');
        await expect(main.getByRole('button')).toHaveCount(0);
        await expect(main.getByRole('link')).toHaveCount(0);
    });

    test('every page has one main and one level-1 heading; the layout adds banner and navigation', async ({
        page,
    }) => {
        await page.goto('/login');
        await expect(heading(page, 'Sign in')).toBeVisible();
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

        await signIn(page);
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        await expect(page.getByRole('banner')).toHaveCount(1);
        await expect(mainNavigation(page)).toHaveCount(1);

        await page.goto('/no-such-page');
        await expect(heading(page, 'Page not found')).toBeVisible();
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    });

    test('the skip link is the first stop and moves focus to main', async ({ page }) => {
        await signIn(page);
        await page.reload();
        await expect(heading(page, 'Dashboard')).toBeFocused();
        await focusDocumentStart(page);

        await page.keyboard.press('Tab');
        const skipLink = page.getByRole('link', { name: 'Skip to main content' });
        await expect(skipLink).toBeFocused();
        await expect(skipLink).toBeVisible();
        await page.keyboard.press('Enter');

        await expect(page.getByRole('main')).toBeFocused();
    });

    test('Escape closes the user menu and returns focus to its button', async ({ page }) => {
        await signIn(page);
        const trigger = page.getByRole('button', { name: 'Account' });
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');

        await openUserMenu(page);
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');

        await expect(page.getByRole('dialog', { name: 'Account' })).toHaveCount(0);
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
        await expect(trigger).toBeFocused();
    });
});

test.describe('layout: mobile', () => {
    test.use({ viewport: MOBILE });

    test('the navigation is behind a menu button that opens and closes it', async ({ page }) => {
        await signIn(page);
        await expect(mainNavigation(page)).toHaveCount(0);
        await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');

        const drawer = await openMobileMenu(page);
        await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
        await expect(drawer.getByRole('navigation', { name: 'Main' })).toBeVisible();
        await drawer.getByRole('button', { name: 'Close' }).click();

        await expect(drawer).toHaveCount(0);
        await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
        await expect(mainNavigation(page)).toHaveCount(0);
    });

    test('choosing the current page closes the menu and keeps the dashboard', async ({ page }) => {
        await signIn(page);
        const drawer = await openMobileMenu(page);

        await drawer.getByRole('link', { name: 'Dashboard' }).click();

        await expect(drawer).toHaveCount(0);
        await expect(page).toHaveURL('/');
        await expect(heading(page, 'Dashboard')).toBeVisible();
    });

    test('the menu marks the current page and links to the dashboard and documents', async ({
        page,
    }) => {
        await signIn(page);
        const drawer = await openMobileMenu(page);
        const navigation = drawer.getByRole('navigation', { name: 'Main' });

        await expectCurrentDashboardLink(page, navigation);
        await expectBuiltDestinations(page, navigation);
    });

    test('Escape closes the menu and returns focus to the menu button', async ({ page }) => {
        await signIn(page);
        await openMobileMenu(page);

        await page.keyboard.press('Escape');

        await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
        await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
        await expect(menuButton(page)).toBeFocused();
    });

    test('the layout has banner and main landmarks and one level-1 heading', async ({ page }) => {
        await signIn(page);

        await expect(page.getByRole('banner')).toHaveCount(1);
        await expect(page.getByRole('main')).toHaveCount(1);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        const drawer = await openMobileMenu(page);
        await expect(drawer.getByRole('navigation', { name: 'Main' })).toHaveCount(1);
    });
});
