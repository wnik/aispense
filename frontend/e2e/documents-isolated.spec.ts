import { expect, test, type Page } from '@playwright/test';
import {
    apiComplete,
    apiCompleteDocument,
    apiCreateVendor,
    apiSystemCategoryId,
    apiUpload,
    DOCUMENTS_API,
    documentList,
    entryLink,
    mainNavigationLink,
    openDocument,
    openDocuments,
    pngFile,
    revealEntry,
    uniqueName,
    withRateLimitRetry,
} from './document-helpers';
import { expectNoWcagViolations, heading, signIn } from './helpers';

// States that need the user's whole document list: the empty states, "load more" to the end,
// and deleting a document. Every test starts by deleting all documents of the e2e user, so this
// file runs last and alone (playwright.config.ts, project "isolated").

const FILTER = /^Only documents needing details/;
const PAGE_SIZE = 25;

/** Deletes every document of the signed-in user through the real API. */
async function deleteAllDocuments(page: Page): Promise<void> {
    for (;;) {
        const response = await page.request.get(`${DOCUMENTS_API}?limit=100`);
        const { items } = (await response.json()) as { items: { id: string }[] };
        if (items.length === 0) {
            return;
        }
        for (const { id } of items) {
            const deleted = await withRateLimitRetry(() =>
                page.request.delete(`${DOCUMENTS_API}/${id}`),
            );
            expect([204, 404]).toContain(deleted.status());
        }
    }
}

test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }) => {
    await signIn(page);
    await deleteAllDocuments(page);
});

test('a user without documents sees the empty state; a filter without match its own', async ({
    page,
}) => {
    await openDocuments(page);
    await expect(page.getByRole('heading', { name: 'No documents yet' })).toBeVisible();
    await expect(documentList(page)).toHaveCount(0);
    await expectNoWcagViolations(page);

    await apiCompleteDocument(page, pngFile(), uniqueName('Vendor', 'pl'));
    await page.reload();
    await expect(documentList(page).getByRole('row')).toHaveCount(1);
    await page.getByRole('switch', { name: FILTER }).focus();
    await page.keyboard.press('Space');
    await expect(page.getByRole('heading', { name: 'No documents need details' })).toBeVisible();
    await expect(page.getByRole('switch', { name: FILTER })).toHaveAccessibleName(/\(0\)$/);
    await expectNoWcagViolations(page);
});

test('the draft count follows the server after a draft is completed', async ({ page }) => {
    const filter = page.getByRole('switch', { name: FILTER });
    const ids = [await apiUpload(page, pngFile()), await apiUpload(page, pngFile())];
    await openDocuments(page);
    await expect(filter).toHaveAccessibleName(/\(2\)$/);

    await apiComplete(page, ids[0] ?? '', {
        amount: '5.00',
        currency: 'PLN',
        expenseDate: '2026-11-11',
        vendorId: await apiCreateVendor(page, uniqueName('Kiosk', 'pl')),
        categoryId: await apiSystemCategoryId(page, 'groceries'),
    });
    await mainNavigationLink(page, 'Dashboard').click();
    await openDocuments(page);
    await expect(filter).toHaveAccessibleName(/\(1\)$/);
});

test('"Load more" by keyboard keeps focus, then the end of the list takes it', async ({ page }) => {
    const files = Array.from({ length: 2 * PAGE_SIZE + 1 }, () => pngFile());
    for (const file of files) {
        await apiUpload(page, file);
    }
    await openDocuments(page);
    await expect(page.getByText(`${String(PAGE_SIZE)} documents shown.`)).toBeAttached();

    const more = page.getByRole('button', { name: 'Load more' });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(`${String(2 * PAGE_SIZE)} documents shown.`)).toBeAttached();
    await expect(more).toBeFocused();

    await page.keyboard.press('Enter');
    const end = page.getByText('All documents are shown.');
    await expect(end).toBeFocused();
    await expect(page.getByText(`${String(files.length)} documents shown.`)).toBeAttached();
    await expect(more).toHaveCount(0);
    // The oldest document, uploaded first, is the last entry.
    await revealEntry(page, files[0]?.name ?? '');
    await expectNoWcagViolations(page);
});

test('deleting asks first; Cancel keeps the document, Delete removes it and its file', async ({
    page,
}) => {
    const file = pngFile();
    const id = await apiUpload(page, file);
    await openDocument(page, id);

    await page.getByRole('button', { name: 'Delete document' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete this document?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(`${file.name} and its stored file will be deleted.`);
    await expectNoWcagViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Delete document' })).toBeFocused();
    expect((await page.request.get(`${DOCUMENTS_API}/${id}`)).status()).toBe(200);

    await page.getByRole('button', { name: 'Delete document' }).click();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(heading(page, 'Documents')).toBeVisible();
    await expect(
        page.getByRole('status').filter({ hasText: `${file.name} was deleted.` }),
    ).toBeAttached();
    await expect(page.getByRole('heading', { name: 'No documents yet' })).toBeVisible();
    expect((await page.request.get(`${DOCUMENTS_API}/${id}`)).status()).toBe(404);
    expect((await page.request.get(`${DOCUMENTS_API}/${id}/file`)).status()).toBe(404);

    // Another document opened afterwards in the same visit stays open.
    const other = pngFile();
    await apiUpload(page, other);
    await mainNavigationLink(page, 'Dashboard').click();
    await openDocuments(page);
    await entryLink(page, other.name).click();
    await expect(page.getByRole('heading', { level: 2, name: other.name })).toBeVisible();
    await expect(page).toHaveURL(/\/documents\/[0-9a-f-]+$/);
});
