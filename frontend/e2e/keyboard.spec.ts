import { expect, test, type Page } from '@playwright/test';
import {
    DESKTOP,
    EMAIL,
    focusDocumentStart,
    heading,
    menuButton,
    MOBILE,
    PASSWORD,
    signInButton,
    tabTo,
} from './helpers';

// Keyboard only: sign in, open the navigation, open the user menu and sign out, with a visible
// focus indicator on every control reached.

async function signInByKeyboard(page: Page): Promise<void> {
    await page.goto('/login');
    await expect(heading(page, 'Sign in')).toBeFocused();
    await tabTo(page, page.getByLabel('Email'));
    await page.keyboard.type(EMAIL);
    await tabTo(page, page.getByLabel('Password'));
    await page.keyboard.type(PASSWORD);
    await tabTo(page, signInButton(page));
    await page.keyboard.press('Enter');
    await expect(heading(page, 'Dashboard')).toBeFocused();
}

async function signOutByKeyboard(page: Page): Promise<void> {
    await focusDocumentStart(page);
    await tabTo(page, page.getByRole('button', { name: 'Account' }));
    await page.keyboard.press('Enter');
    const menu = page.getByRole('dialog', { name: 'Account' });
    await expect(menu).toBeVisible();
    await expect(menu.getByText(EMAIL)).toBeVisible();
    await tabTo(page, menu.getByRole('button', { name: 'Sign out' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/login');
    await expect(heading(page, 'Sign in')).toBeFocused();
}

test.describe('keyboard: desktop', () => {
    test.use({ viewport: DESKTOP });

    test('a keyboard user signs in, navigates, opens the user menu and signs out', async ({
        page,
    }) => {
        await signInByKeyboard(page);

        await focusDocumentStart(page);
        const navigation = page.getByRole('navigation', { name: 'Main' });
        await tabTo(page, navigation.getByRole('link', { name: 'Dashboard' }));
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL('/');

        await signOutByKeyboard(page);
    });
});

test.describe('keyboard: mobile', () => {
    test.use({ viewport: MOBILE });

    test('a keyboard user signs in, opens the menu, opens the user menu and signs out', async ({
        page,
    }) => {
        await signInByKeyboard(page);

        await focusDocumentStart(page);
        await tabTo(page, menuButton(page));
        await page.keyboard.press('Enter');
        const drawer = page.getByRole('dialog', { name: 'Menu' });
        await expect(drawer).toBeVisible();
        await tabTo(page, drawer.getByRole('link', { name: 'Dashboard' }));
        await page.keyboard.press('Enter');
        await expect(drawer).toHaveCount(0);
        await expect(page).toHaveURL('/');

        await signOutByKeyboard(page);
    });
});
