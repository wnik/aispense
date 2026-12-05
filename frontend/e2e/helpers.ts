import { AxeBuilder } from '@axe-core/playwright';
import {
    expect,
    type BrowserContext,
    type Cookie,
    type Locator,
    type Page,
} from '@playwright/test';

// Shared steps of the end-to-end suite: the real browser, app, API and database. The user is
// created by docker-compose.e2e.yml with bin/console app:users:create.
export const EMAIL = process.env['E2E_USER_EMAIL'] ?? 'e2e@example.com';
export const PASSWORD = process.env['E2E_USER_PASSWORD'] ?? 'e2e-password-123';
export const SESSION_COOKIE = '__Host-jwt';
export const DESKTOP = { width: 1280, height: 800 };
export const MOBILE = { width: 360, height: 740 };
export const NARROW = { width: 320, height: 740 };

/** The REST resources of the users module, as the browser requests them. */
export const SESSIONS = '/api/sessions';
export const CURRENT_SESSION = '/api/sessions/current';
export const CURRENT_USER = '/api/users/me';
/** Route pattern for the session check (GET /api/users/me) used by page.route/unroute. */
export const SESSION_CHECK_ROUTE = `**${CURRENT_USER}`;

const WCAG_21_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const SLOW_LATENCY_MS = 2500;

export function heading(page: Page, name: string): Locator {
    return page.getByRole('heading', { level: 1, name });
}

export function signInButton(page: Page): Locator {
    return page.getByRole('button', { name: 'Sign in', exact: true });
}

export async function fillSignInForm(page: Page, password = PASSWORD): Promise<void> {
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Password').fill(password);
}

/** Signs in through the form on /login and waits for the dashboard. */
export async function signIn(page: Page): Promise<void> {
    await page.goto('/login');
    await fillSignInForm(page);
    await signInButton(page).click();
    await expect(heading(page, 'Dashboard')).toBeVisible();
}

export async function openUserMenu(page: Page): Promise<Locator> {
    await page.getByRole('button', { name: 'Account' }).click();
    const menu = page.getByRole('dialog', { name: 'Account' });
    await expect(menu).toBeVisible();
    return menu;
}

/** The mobile "Menu" button; behind the open drawer it is hidden from the accessibility tree. */
export function menuButton(page: Page): Locator {
    return page.getByRole('button', { name: 'Menu', exact: true, includeHidden: true });
}

/** Opens the mobile navigation drawer and returns it. */
export async function openMobileMenu(page: Page): Promise<Locator> {
    await menuButton(page).click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    return drawer;
}

/** Presses Tab until `target` has focus (at most `limit` times), then checks its focus style. */
export async function tabTo(page: Page, target: Locator, limit = 15): Promise<void> {
    for (let presses = 0; presses < limit; presses += 1) {
        if (await target.evaluate((element) => element === document.activeElement)) {
            break;
        }
        await page.keyboard.press('Tab');
    }
    await expect(target).toBeFocused();
    await expectVisibleFocus(page);
}

/** Moves focus to the start of the document, as a fresh load without a focused heading would. */
export async function focusDocumentStart(page: Page): Promise<void> {
    await page.evaluate(() => {
        document.body.tabIndex = -1;
        document.body.focus();
        document.body.removeAttribute('tabindex');
    });
}

export async function signOut(page: Page): Promise<void> {
    const menu = await openUserMenu(page);
    await menu.getByRole('button', { name: 'Sign out' }).click();
}

export async function sessionCookie(context: BrowserContext): Promise<Cookie | undefined> {
    return (await context.cookies()).find((cookie) => cookie.name === SESSION_COOKIE);
}

export async function storedItems(page: Page): Promise<number> {
    return page.evaluate(() => localStorage.length + sessionStorage.length);
}

export async function expectNoWcagViolations(page: Page): Promise<void> {
    const results = await new AxeBuilder({ page }).withTags(WCAG_21_AA).analyze();
    expect(results.violations).toEqual([]);
}

/** Counts the requests the browser sends to an API path, e.g. POST /api/sessions. */
export function countRequests(page: Page, method: string, path: string): () => number {
    let count = 0;
    page.on('request', (request) => {
        if (request.method() === method && new URL(request.url()).pathname === path) {
            count += 1;
        }
    });
    return () => count;
}

/** Records the origin of every request the page sends (data: URLs aside). */
export function recordOrigins(page: Page): Set<string> {
    const origins = new Set<string>();
    page.on('request', (request) => {
        if (!request.url().startsWith('data:')) {
            origins.add(new URL(request.url()).origin);
        }
    });
    return origins;
}

/** Slows every request of the page down with Chromium's network emulation; returns the undo. */
export async function throttleNetwork(page: Page): Promise<() => Promise<void>> {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    const emulate = (latency: number) =>
        cdp.send('Network.emulateNetworkConditions', {
            offline: false,
            latency,
            downloadThroughput: -1,
            uploadThroughput: -1,
        });
    await emulate(SLOW_LATENCY_MS);
    return async () => {
        await emulate(0);
    };
}

/**
 * Holds the real GET /api/users/me back before the browser sends it (the answer itself is the
 * server's). Network emulation would also slow down every module of the dev server.
 */
export async function delaySessionCheck(page: Page): Promise<void> {
    await page.route(SESSION_CHECK_ROUTE, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, SLOW_LATENCY_MS));
        await route.continue();
    });
}

/** Makes the browser fail GET /api/users/me as if the server could not be reached. */
export async function blockSessionCheck(page: Page): Promise<void> {
    await page.route(SESSION_CHECK_ROUTE, (route) => route.abort('connectionfailed'));
}

export async function expectNoHorizontalScroll(page: Page): Promise<void> {
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
}

/** The focused element draws a visible focus indicator (an outline of non-zero width). */
export async function expectVisibleFocus(page: Page): Promise<void> {
    const outline = await page.evaluate(() => {
        const element = document.activeElement;
        if (element === null || element === document.body) {
            return null;
        }
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(outline).not.toBeNull();
    expect(outline?.style).not.toBe('none');
    expect(outline?.width).toBeGreaterThan(0);
}

/** The value a CSS custom property resolves to for `property` (e.g. color), as computed. */
export async function resolvedToken(page: Page, token: string, property: string): Promise<string> {
    return page.evaluate(
        ([name, cssProperty]) => {
            const probe = document.createElement('div');
            probe.style.setProperty(cssProperty, `var(${name})`);
            document.body.append(probe);
            const value = getComputedStyle(probe).getPropertyValue(cssProperty);
            probe.remove();
            return value;
        },
        [token, property] as const,
    );
}

function channels(color: string): number[] {
    const values = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    expect(values).toHaveLength(3);
    return values;
}

function luminance(color: string): number {
    const [red = 0, green = 0, blue = 0] = channels(color).map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast ratio of two computed `rgb(...)` colours. */
export function contrastRatio(first: string, second: string): number {
    const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
    return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}
