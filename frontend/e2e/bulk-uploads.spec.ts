import { expect, test, type Page } from '@playwright/test';
import {
    apiDocumentCount,
    chooseFiles,
    documentList,
    DOCUMENTS_API,
    dropFiles,
    expectNoUploadWithin,
    fileProgress,
    type FilePayload,
    manyPngs,
    mainNavigationLink,
    openDocuments,
    revealEntry,
    totalProgress,
    trackUploads,
    UPLOAD_CONCURRENCY,
    uploadPanel,
} from './document-helpers';
import { countRequests, heading, signIn, signInButton, signOut } from './helpers';

// Batches of 100 files: concurrency, a responsive page, a bounded panel and list, throttled list
// refreshes, and what reload, sign-out and an expired session do to a running batch. This file
// runs after the parallel specs, one test at a time (playwright.config.ts, project "bulk"), so
// the upload rate limit of the one e2e user is not shared with other tests.

const BATCH = 100;
const PANEL_ROW_LIMIT = 50;
/** An interaction while 100 files upload must finish within this time (NFR-22). */
const INTERACTION_BUDGET_MS = 2000;
/** Uploads are held this long in the browser so a batch is still running when the test acts. */
const HOLD_MS = 400;

test.describe.configure({ timeout: 300_000 });

test.beforeEach(async ({ page }) => {
    await signIn(page);
    await openDocuments(page);
});

/** Holds every upload request for HOLD_MS before sending it unchanged to the real API. */
async function slowUploads(page: Page): Promise<void> {
    await page.route(`**${DOCUMENTS_API}`, async (route) => {
        if (route.request().method() !== 'POST') {
            await route.fallback();
            return;
        }
        await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
        // The app may have aborted the request meanwhile (reload, sign-out).
        await route.continue().catch(() => undefined);
    });
}

/** How many files of the batch the panel reports as uploaded. */
async function uploadedCount(page: Page): Promise<number> {
    const text = (await totalProgress(page).getAttribute('aria-valuetext')) ?? '';
    return Number(/^(\d+) of /.exec(text)?.[1] ?? '0');
}

async function waitUntilSomeUploaded(page: Page, atLeast: number): Promise<void> {
    await expect
        .poll(() => uploadedCount(page), { timeout: 60_000 })
        .toBeGreaterThanOrEqual(atLeast);
}

/** The names of the files whose row the panel shows as done. */
async function doneNames(page: Page, files: readonly FilePayload[]): Promise<string[]> {
    const names: string[] = [];
    for (const { name } of files) {
        const bar = fileProgress(page, name);
        if ((await bar.count()) > 0 && (await bar.getAttribute('aria-valuetext')) === 'Done') {
            names.push(name);
        }
    }
    return names;
}

async function storedOfBatch(page: Page, prefix: string): Promise<number> {
    const response = await page.request.get(`${DOCUMENTS_API}?limit=100`);
    const { items } = (await response.json()) as { items: { fileName: string }[] };
    return items.filter((item) => item.fileName.startsWith(prefix)).length;
}

test('100 dropped files upload 3 at a time while the user keeps working', async ({ page }) => {
    const files = manyPngs(BATCH, 'bulk-drop');
    const uploads = trackUploads(page);
    const listRequests = countRequests(page, 'GET', DOCUMENTS_API);

    await dropFiles(page, files);
    await expect(totalProgress(page)).toHaveAttribute('aria-valuetext', /of 100 uploaded$/);
    await expect(
        uploadPanel(page).getByRole('grid', { name: 'Files in this upload' }).getByRole('row'),
    ).toHaveCount(PANEL_ROW_LIMIT);
    await expect(
        uploadPanel(page).getByText(`${String(BATCH - PANEL_ROW_LIMIT)} more files`),
    ).toBeVisible();

    // The page answers while the batch runs: a navigation there and back is quick.
    const startedAt = Date.now();
    await mainNavigationLink(page, 'Dashboard').click();
    await expect(heading(page, 'Dashboard')).toBeVisible();
    expect(Date.now() - startedAt).toBeLessThan(INTERACTION_BUDGET_MS);
    await mainNavigationLink(page, 'Documents').click();
    await expect(heading(page, 'Documents')).toBeVisible();

    await expect(totalProgress(page)).toHaveAttribute('aria-valuetext', '100 of 100 uploaded', {
        timeout: 240_000,
    });
    expect(uploads.peak()).toBeLessThanOrEqual(UPLOAD_CONCURRENCY);
    expect(uploads.sent()).toBeGreaterThanOrEqual(BATCH);
    // The list follows the finished uploads without a reload, with few list requests.
    await revealEntry(page, files[BATCH - 1]?.name ?? '');
    expect(listRequests()).toBeLessThan(BATCH / 4);
});

test('after loading many pages the list keeps few rows in the page', async ({ page }) => {
    const more = page.getByRole('button', { name: 'Load more' });
    for (let pages = 1; pages < 4; pages += 1) {
        await more.click();
        await expect(page.getByRole('button', { name: 'Loading more…' })).toHaveCount(0);
    }
    await expect(page.getByText('100 documents shown.')).toBeAttached();
    const rendered = await documentList(page).getByRole('row').count();
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(40);

    const startedAt = Date.now();
    await documentList(page).evaluate((element) => {
        element.scrollTo(0, element.scrollHeight);
    });
    await expect(more).toBeInViewport();
    expect(Date.now() - startedAt).toBeLessThan(INTERACTION_BUDGET_MS);
});

test('100 files chosen by keyboard: a reload keeps the uploaded ones and sends no more', async ({
    page,
}) => {
    await slowUploads(page);
    const files = manyPngs(BATCH, 'bulk-reload');
    const prefix = files[0]?.name.slice(0, -'001.png'.length) ?? '';
    await chooseFiles(page, files);
    await expect(totalProgress(page)).toHaveAttribute('aria-valuetext', /of 100 uploaded$/);
    await waitUntilSomeUploaded(page, 5);
    const done = await doneNames(page, files);

    await page.reload();
    await expect(heading(page, 'Documents')).toBeVisible();
    await expect(uploadPanel(page)).toHaveCount(0);
    await expectNoUploadWithin(page, 3000);
    const stored = await storedOfBatch(page, prefix);
    expect(stored).toBeGreaterThanOrEqual(done.length);
    expect(stored).toBeLessThan(BATCH);
    for (const name of done.slice(0, 2)) {
        await revealEntry(page, name);
    }
    await expectNoUploadWithin(page, 2000);
    expect(await storedOfBatch(page, prefix)).toBe(stored);
});

test('signing out during a batch stops it and leaves no upload data behind', async ({ page }) => {
    await slowUploads(page);
    const files = manyPngs(BATCH, 'bulk-signout');
    await chooseFiles(page, files);
    await waitUntilSomeUploaded(page, 3);

    await signOut(page);
    await expect(signInButton(page)).toBeVisible();
    await expectNoUploadWithin(page, 3000);

    await signIn(page);
    await expect(uploadPanel(page)).toHaveCount(0);
    await expectNoUploadWithin(page, 2000);
    expect(await apiDocumentCount(page, files[BATCH - 1]?.name ?? '')).toBe(0);
});

test('an expired session during a batch stops it and asks to sign in again', async ({ page }) => {
    const files = manyPngs(BATCH, 'bulk-expired');
    let answered = 0;
    // The real server would answer 401 once the cookie expired; the browser gets that answer
    // on the fourth upload instead of waiting an hour for the token to expire.
    await page.route(`**${DOCUMENTS_API}`, async (route) => {
        if (route.request().method() !== 'POST') {
            await route.fallback();
            return;
        }
        answered += 1;
        await (answered === 4
            ? route.fulfill({ status: 401, json: { code: 'unauthorized', message: 'Expired.' } })
            : route.continue().catch(() => undefined));
    });
    await chooseFiles(page, files);

    await expect(signInButton(page)).toBeVisible({ timeout: 30_000 });
    await expectNoUploadWithin(page, 3000);
    await expect(uploadPanel(page)).toHaveCount(0);
});
