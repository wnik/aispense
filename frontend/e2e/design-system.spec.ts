import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    blockSessionCheck,
    contrastRatio,
    DESKTOP,
    focusDocumentStart,
    heading,
    menuButton,
    MOBILE,
    resolvedToken,
    SESSION_CHECK_ROUTE,
    signIn,
    signInButton,
    storedItems,
    tabTo,
} from './helpers';

// The design system as the user sees it: token values on the page, light and dark themes that
// follow the operating system, visible focus and non-text contrast in both themes.
const THEMES = ['light', 'dark'] as const;
const MIN_NON_TEXT_CONTRAST = 3;

interface PageColours {
    readonly background: string;
    readonly text: string;
}

async function bodyColours(page: Page): Promise<PageColours> {
    return page.evaluate(() => {
        const style = getComputedStyle(document.body);
        return { background: style.backgroundColor, text: style.color };
    });
}

async function tokenColours(page: Page): Promise<PageColours> {
    return {
        background: await resolvedToken(page, '--color-bg', 'background-color'),
        text: await resolvedToken(page, '--color-text', 'color'),
    };
}

/** The colour actually painted behind an element: its first ancestor with a background. */
async function backgroundBehind(element: Locator): Promise<string> {
    return element.evaluate((start) => {
        for (let node: Element | null = start; node !== null; node = node.parentElement) {
            const colour = getComputedStyle(node).backgroundColor;
            if (colour !== 'rgba(0, 0, 0, 0)' && colour !== 'transparent') {
                return colour;
            }
        }
        return getComputedStyle(document.body).backgroundColor;
    });
}

function expectContrast(first: string, second: string): void {
    expect(contrastRatio(first, second)).toBeGreaterThanOrEqual(MIN_NON_TEXT_CONTRAST);
}

test.describe('design system: tokens', () => {
    test.use({ viewport: DESKTOP });

    test('sign-in and dashboard take background, text and font from the tokens', async ({
        page,
    }) => {
        await page.goto('/login');
        await expect(heading(page, 'Sign in')).toBeVisible();
        const fontToken = await resolvedToken(page, '--font-family-sans', 'font-family');
        expect(await bodyColours(page)).toEqual(await tokenColours(page));
        await expect(page.locator('body')).toHaveCSS('font-family', fontToken);

        await signIn(page);
        expect(await bodyColours(page)).toEqual(await tokenColours(page));
        await expect(page.locator('body')).toHaveCSS('font-family', fontToken);
    });

    test('the theme follows the operating system, live, and nothing is stored', async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/login');
        await expect(heading(page, 'Sign in')).toBeVisible();
        const lightSignIn = await bodyColours(page);
        expect(lightSignIn).toEqual(await tokenColours(page));

        await page.emulateMedia({ colorScheme: 'dark' });
        const darkSignIn = await bodyColours(page);
        expect(darkSignIn).toEqual(await tokenColours(page));
        expect(darkSignIn.background).not.toBe(lightSignIn.background);
        expect(darkSignIn.text).not.toBe(lightSignIn.text);

        await signIn(page);
        expect(await bodyColours(page)).toEqual(darkSignIn);
        await page.emulateMedia({ colorScheme: 'light' });
        expect(await bodyColours(page)).toEqual(lightSignIn);
        await page.goto('/no-such-page');
        await expect(heading(page, 'Page not found')).toBeVisible();

        expect(await storedItems(page)).toBe(0);
    });
});

for (const colorScheme of THEMES) {
    test.describe(`design system: ${colorScheme} theme`, () => {
        test.use({ colorScheme, viewport: DESKTOP });

        test('field borders and the focus indicator have 3:1 contrast', async ({ page }) => {
            await page.goto('/login');
            const email = page.getByLabel('Email');
            await tabTo(page, email);

            const field = await email.evaluate((element) => {
                const style = getComputedStyle(element);
                return { border: style.borderTopColor, outline: style.outlineColor };
            });
            expectContrast(field.border, await backgroundBehind(email));
            expectContrast(field.border, await backgroundBehind(email.locator('..')));
            expectContrast(field.outline, await backgroundBehind(email.locator('..')));
        });

        test('navigation icons have 3:1 contrast', async ({ page }) => {
            await signIn(page);
            const link = page
                .getByRole('navigation', { name: 'Main' })
                .getByRole('link', { name: 'Dashboard' });

            const iconColour = await link.evaluate((element) => {
                const icon = element.querySelector('svg');
                return icon === null ? '' : getComputedStyle(icon).color;
            });
            expectContrast(iconColour, await backgroundBehind(link));
        });

        test('fields and buttons are operated by keyboard with visible focus', async ({ page }) => {
            await signIn(page);
            await blockSessionCheck(page);
            await page.reload();
            await expect(heading(page, 'Connection problem')).toBeVisible();
            await page.unroute(SESSION_CHECK_ROUTE);
            await tabTo(page, page.getByRole('button', { name: 'Try again' }));
            await page.keyboard.press('Enter');
            await expect(heading(page, 'Dashboard')).toBeFocused();

            await focusDocumentStart(page);
            await tabTo(page, page.getByRole('button', { name: 'Account' }));
            await page.keyboard.press('Enter');
            await expect(page.getByRole('dialog', { name: 'Account' })).toBeVisible();
            await page.keyboard.press('Escape');

            await page.setViewportSize(MOBILE);
            await focusDocumentStart(page);
            await tabTo(page, menuButton(page));
            await page.keyboard.press('Enter');
            await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
        });

        test('the sign-in form is filled and sent by keyboard with visible focus', async ({
            page,
        }) => {
            await page.goto('/login');
            await tabTo(page, page.getByLabel('Email'));
            await page.keyboard.type('someone@example.com');
            await tabTo(page, page.getByLabel('Password'));
            await page.keyboard.type('wrong-password');
            await tabTo(page, signInButton(page));
            await page.keyboard.press('Enter');

            await expect(page.getByRole('alert')).toHaveText('Invalid credentials.');
        });
    });
}
