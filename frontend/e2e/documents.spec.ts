import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    apiComplete,
    apiCreateVendor,
    apiSystemCategoryId,
    apiUpload,
    documentList,
    DOCUMENTS_API,
    dropFiles,
    entryLink,
    mainNavigationLink,
    openDocuments,
    pngFile,
    revealEntry,
    uniqueName,
} from './document-helpers';
import {
    countRequests,
    expectNoWcagViolations,
    heading,
    MOBILE,
    openMobileMenu,
    signIn,
} from './helpers';

// The Documents page: navigation, entries per status, the drafts filter with its count, and the
// loading and error states of the list. Empty states, exact draft counts and "load more" to the
// end are proven in documents-isolated.spec.ts, which runs alone.

/** GET /api/documents (the list), not the summary or a single document. */
const LIST_ROUTE = (url: URL): boolean => url.pathname === DOCUMENTS_API;
const FILTER = /^Only documents needing details/;

function draftFilter(page: Page) {
    return page.getByRole('switch', { name: FILTER });
}

/** A row's 1-based position in the whole virtualised list (its `aria-rowindex`). */
async function rowPosition(row: Locator): Promise<number> {
    return Number(await row.getAttribute('aria-rowindex'));
}

test.beforeEach(async ({ page }) => {
    await signIn(page);
});

test('the navigation leads to Documents and marks it current', async ({ page }) => {
    await openDocuments(page);
    await expect(mainNavigationLink(page, 'Documents')).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle(/^Documents/);
    await expect(page.getByRole('region', { name: 'Upload documents' })).toBeVisible();
    await expectNoWcagViolations(page);
});

test.describe('on a phone', () => {
    test.use({ viewport: MOBILE });

    test('the menu leads to Documents and marks it current', async ({ page }) => {
        const drawer = await openMobileMenu(page);
        await drawer.getByRole('link', { name: 'Documents' }).click();
        await expect(heading(page, 'Documents')).toBeVisible();
        const again = await openMobileMenu(page);
        await expect(again.getByRole('link', { name: 'Documents' })).toHaveAttribute(
            'aria-current',
            'page',
        );
    });
});

test('entries are newest first and show their facts per status', async ({ page }) => {
    const older = pngFile();
    const newer = pngFile();
    const vendor = uniqueName('Orlen', 'pl');
    const olderId = await apiUpload(page, older, 'invoice');
    await apiComplete(page, olderId, {
        amount: '250.40',
        currency: 'PLN',
        expenseDate: '2026-11-03',
        vendorId: await apiCreateVendor(page, vendor),
        categoryId: await apiSystemCategoryId(page, 'fuel'),
    });
    await apiUpload(page, newer, 'bill');
    await openDocuments(page);

    const complete = await revealEntry(page, older.name);
    const completePosition = await rowPosition(complete);
    await expect(complete).toContainText(vendor);
    await expect(complete).toContainText('250.40 PLN');
    await expect(complete).toContainText('2026-11-03');
    await expect(complete).toContainText('Paliwo — Transport');
    await expect(complete).toContainText('Invoice');
    await expect(complete.getByText('Complete', { exact: true })).toBeVisible();
    await expect(complete.getByRole('link', { name: `Open: ${older.name}` })).toBeVisible();

    const draft = await revealEntry(page, newer.name);
    const draftPosition = await rowPosition(draft);
    await expect(draft).toContainText(newer.name);
    await expect(draft).toContainText(/Bill · uploaded/);
    await expect(draft.getByText('Details missing', { exact: true })).toBeVisible();

    // Positions in the whole list, read while each row was in view: the virtualiser unmounts
    // rows out of view, and other tests may add documents between the two.
    expect(draftPosition).toBeGreaterThan(0);
    expect(draftPosition).toBeLessThan(completePosition);
    await expectNoWcagViolations(page);
});

test('the list moves by keyboard and opens a document', async ({ page }) => {
    const file = pngFile();
    await apiUpload(page, file);
    await openDocuments(page);
    const row = await revealEntry(page, file.name);
    await row.getByRole('link').focus();
    await page.keyboard.press('Enter');
    await expect(heading(page, 'Document')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: file.name })).toBeVisible();
});

test('a new upload refreshing the list keeps keyboard focus in the list', async ({ page }) => {
    const file = pngFile();
    await apiUpload(page, file);
    await openDocuments(page);
    await (await revealEntry(page, file.name)).getByRole('link').focus();

    // A drop does not move focus; the upload makes a new newest entry and a fresh list layout.
    const dropped = pngFile();
    await dropFiles(page, [dropped]);
    await expect(entryLink(page, dropped.name)).toBeAttached({ timeout: 20_000 });
    await expect
        .poll(() => page.evaluate(() => document.activeElement?.closest('[role="grid"]') !== null))
        .toBe(true);
    await expectNoWcagViolations(page);
});

test('the drafts filter shows only drafts and the count of all drafts', async ({ page }) => {
    const draft = pngFile();
    const complete = pngFile();
    await apiUpload(page, draft);
    const completeId = await apiUpload(page, complete);
    await apiComplete(page, completeId, {
        amount: '9.99',
        currency: 'PLN',
        expenseDate: '2026-11-10',
        vendorId: await apiCreateVendor(page, uniqueName('Shop', 'pl')),
        categoryId: await apiSystemCategoryId(page, 'groceries'),
    });
    await openDocuments(page);
    const toggle = draftFilter(page);
    await expect(toggle).toHaveAccessibleName(/\(\d+\+?\)$/);
    await expect(toggle).not.toBeChecked();

    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toBeChecked();
    await revealEntry(page, draft.name);
    await expect(documentList(page).getByText('Complete', { exact: true })).toHaveCount(0);
    await expect(
        documentList(page).getByRole('link', { name: `Open: ${complete.name}` }),
    ).toHaveCount(0);
    await expectNoWcagViolations(page);
});

test('a document deleted elsewhere shows a clear message and refreshes the list', async ({
    page,
}) => {
    const file = pngFile();
    const id = await apiUpload(page, file);
    await openDocuments(page);
    await (await revealEntry(page, file.name)).getByRole('link').click();
    await expect(page.getByRole('heading', { level: 2, name: file.name })).toBeVisible();

    expect((await page.request.delete(`${DOCUMENTS_API}/${id}`)).status()).toBe(204);
    const listRequests = countRequests(page, 'GET', DOCUMENTS_API);
    await page.getByLabel('Kind').selectOption('invoice');
    const gone = page
        .getByRole('alert')
        .filter({ hasText: 'This document no longer exists. It may have been deleted.' });
    await expect(gone).toBeVisible();
    await expect.poll(listRequests).toBeGreaterThan(0);
    await expectNoWcagViolations(page);

    await page.getByRole('link', { name: 'Back to Documents' }).click();
    await expect(page.getByText('Loading documents…')).toHaveCount(0);
    await expect(entryLink(page, file.name)).toHaveCount(0);
});

test('a slow list shows a loading state', async ({ page }) => {
    await page.route(LIST_ROUTE, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
    });
    await mainNavigationLink(page, 'Documents').click();
    await expect(page.getByRole('status').filter({ hasText: 'Loading documents…' })).toBeVisible();
    await expectNoWcagViolations(page);
    await expect(documentList(page)).toBeVisible({ timeout: 10_000 });
});

test('a failed list shows an error with "Try again"', async ({ page }) => {
    await page.route(LIST_ROUTE, (route) => route.abort('connectionfailed'));
    await mainNavigationLink(page, 'Documents').click();
    const tryAgain = page.getByRole('button', { name: 'Try again' });
    await expect(tryAgain).toBeVisible();
    await expect(page.getByRole('alert')).toBeVisible();
    await expectNoWcagViolations(page);

    await page.unroute(LIST_ROUTE);
    await tryAgain.click();
    await expect(documentList(page)).toBeVisible();
});

test('a failed background reload keeps the list and offers "Try again"', async ({ page }) => {
    const shown = pngFile();
    await apiUpload(page, shown);
    await openDocuments(page);
    await revealEntry(page, shown.name);

    // Only the list reload fails; the upload (POST to the same path) goes through.
    await page.route(LIST_ROUTE, (route) =>
        route.request().method() === 'GET' ? route.abort('connectionfailed') : route.fallback(),
    );
    const dropped = pngFile();
    await dropFiles(page, [dropped]);
    const note = page.getByRole('alert').filter({ hasText: "We couldn't update the list" });
    await expect(note).toBeVisible({ timeout: 20_000 });
    await expect(entryLink(page, shown.name)).toBeAttached();
    await expectNoWcagViolations(page);

    await page.unroute(LIST_ROUTE);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(documentList(page)).toBeVisible();
    await revealEntry(page, dropped.name);
    await expect(note).toHaveCount(0);
});

test('switching the filter cancels the list request still running', async ({ page }) => {
    await page.route(LIST_ROUTE, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue().catch(() => undefined);
    });
    const aborted: string[] = [];
    page.on('requestfailed', (request) => {
        if (new URL(request.url()).pathname === DOCUMENTS_API) {
            aborted.push(request.url());
        }
    });
    await mainNavigationLink(page, 'Documents').click();
    // The switch's input is visually hidden: a pointer user clicks its visible label.
    await page.getByText(FILTER).click();
    await expect(draftFilter(page)).toBeChecked();
    await expect(documentList(page)).toBeVisible({ timeout: 10_000 });
    expect(aborted.some((url) => !url.includes('status='))).toBe(true);
});

test('a status this version does not know shows a neutral label and no error', async ({ page }) => {
    // The one e2e user cannot hold a document with an unknown stored status, so the real list
    // answer is rewritten in the browser: the first entry gets the status the backend reports for
    // an unknown stored number ("unknown").
    await page.route(LIST_ROUTE, async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as { items: { status: string }[] };
        const [first] = body.items;
        if (first !== undefined) {
            first.status = 'unknown';
        }
        await route.fulfill({ response, json: body });
    });
    await apiUpload(page, pngFile());
    await openDocuments(page);
    await expect(documentList(page).getByText('Processing', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expectNoWcagViolations(page);
});
