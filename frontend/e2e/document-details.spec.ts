import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
    apiCompleteDocument,
    apiCreateVendor,
    apiUpload,
    categoryField,
    chooseCategory,
    chooseVendor,
    detailsForm,
    DOCUMENTS_API,
    openDocument,
    openDocuments,
    pngFile,
    revealEntry,
    searchIn,
    selectButton,
    selectSearch,
    uniqueName,
} from './document-helpers';
import { expectNoWcagViolations, SESSION_COOKIE, sessionCookie, signIn } from './helpers';

// The document page: completing a draft (amount in the currency's digits, date, vendor,
// category), field errors, editing a complete document, the vendor search and the NIP check,
// viewing and downloading the file with the cookie only, and no double submit.

const isDetailsPut = (url: URL): boolean => /^\/api\/documents\/[^/]+\/details$/.test(url.pathname);
const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];

function amountField(page: Page): Locator {
    return detailsForm(page).getByRole('textbox', { name: 'Total amount' });
}

/** A Polish NIP with a valid checksum, different in every call. */
function validNip(): string {
    for (;;) {
        const digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
        const check =
            digits.reduce((sum, digit, index) => sum + digit * (NIP_WEIGHTS[index] ?? 0), 0) % 11;
        if (check !== 10 && digits[0] !== 0) {
            return `${digits.join('')}${String(check)}`;
        }
    }
}

/** A NIP whose last digit breaks the checksum. */
function invalidNip(): string {
    const nip = validNip();
    return `${nip.slice(0, 9)}${String((Number(nip.slice(9)) + 1) % 10)}`;
}

async function fillDetails(
    page: Page,
    amount: string,
    currency: string,
    vendor: string,
): Promise<void> {
    await amountField(page).fill(amount);
    await detailsForm(page).getByLabel('Currency').selectOption(currency);
    await detailsForm(page).getByLabel('Expense date').fill('2026-11-15');
    await chooseVendor(page, vendor);
    await chooseCategory(page, 'Paliwo', 'Paliwo — Transport (subcategory)');
}

async function saveDetails(page: Page): Promise<void> {
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await expect(page.getByText('Details saved.')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
    await signIn(page);
});

test('a valid form completes a draft and the list shows the expense', async ({ page }) => {
    const file = pngFile();
    const vendor = uniqueName('Orlen', 'pl');
    const id = await apiUpload(page, file);
    await apiCreateVendor(page, vendor);
    await openDocument(page, id);
    await expect(page.getByText('Details missing', { exact: true })).toBeVisible();
    await expect(detailsForm(page).getByLabel('Currency')).toHaveValue('PLN');
    await expectNoWcagViolations(page);

    await fillDetails(page, '250.40', 'PLN', vendor);
    await saveDetails(page);
    await expect(page.getByText('Complete', { exact: true })).toBeVisible();

    await openDocuments(page);
    const row = await revealEntry(page, file.name);
    await expect(row).toContainText('250.40 PLN');
    await expect(row).toContainText(vendor);
    await expect(row).toContainText('Paliwo — Transport');
    await expect(row.getByText('Complete', { exact: true })).toBeVisible();
});

test('the amount takes as many decimals as the currency has', async ({ page }) => {
    const yen = pngFile();
    const dinar = pngFile();
    const vendor = uniqueName('Duty Free', 'jp');
    await apiCreateVendor(page, vendor);

    await openDocument(page, await apiUpload(page, yen));
    await fillDetails(page, '12.5', 'JPY', vendor);
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await expect(amountField(page)).toHaveAttribute('aria-invalid', 'true');
    await amountField(page).fill('1500');
    await saveDetails(page);

    await openDocument(page, await apiUpload(page, dinar));
    await fillDetails(page, '2.125', 'KWD', vendor);
    await saveDetails(page);

    await openDocuments(page);
    await expect(await revealEntry(page, yen.name)).toContainText('1500 JPY');
    await expect(await revealEntry(page, dinar.name)).toContainText('2.125 KWD');
});

test('invalid values are marked field by field and keep what was typed', async ({ page }) => {
    await openDocument(page, await apiUpload(page, pngFile()));
    const description = await amountField(page).evaluate((element) =>
        element.getAttribute('aria-describedby'),
    );
    await amountField(page).fill('-3');
    await detailsForm(page).getByLabel('Expense date').fill('2099-01-01');
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();

    await expect(
        page.getByText('Some values need your attention. See the marked fields.'),
    ).toBeVisible();
    await expect(amountField(page)).toBeFocused();
    await expect(amountField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(amountField(page)).not.toHaveAttribute('aria-describedby', description ?? '');
    await expect(amountField(page)).toHaveValue('-3');
    await expect(detailsForm(page).getByLabel('Expense date')).toHaveAttribute(
        'aria-invalid',
        'true',
    );
    await expect(detailsForm(page).getByLabel('Expense date')).toHaveValue('2099-01-01');
    // A select's button cannot be aria-invalid; its error message is its description.
    await expect(selectButton(page, 'Vendor')).toHaveAccessibleDescription(/\S/);
    await expect(categoryField(page)).toHaveAccessibleDescription(/\S/);
    await expectNoWcagViolations(page);
});

test('a complete document opens prefilled, saves edits and keeps its file', async ({ page }) => {
    const file = pngFile();
    const vendor = uniqueName('Biedronka', 'pl');
    const id = await apiCompleteDocument(page, file, vendor, '12.50');
    await openDocument(page, id);
    await expect(amountField(page)).toHaveValue('12.50');
    await expect(selectButton(page, 'Vendor')).toHaveText(vendor);
    await expect(page.getByRole('button', { name: 'Choose files' })).toHaveCount(0);

    await amountField(page).fill('0');
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await expect(amountField(page)).toHaveAttribute('aria-invalid', 'true');
    await amountField(page).fill('99.90');
    await saveDetails(page);

    await page.getByLabel('Kind').selectOption('invoice');
    await expect(page.getByText('Kind saved.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Kind')).toHaveValue('invoice');

    await openDocuments(page);
    const row = await revealEntry(page, file.name);
    await expect(row).toContainText('99.90 PLN');
    await expect(row).toContainText('Invoice');
});

test('the vendor search waits for a pause in typing and cancels the stale request', async ({
    page,
}) => {
    await openDocument(page, await apiUpload(page, pngFile()));
    const searches: string[] = [];
    const aborted: string[] = [];
    page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/vendors' && request.method() === 'GET') {
            searches.push(request.url());
        }
    });
    page.on('requestfailed', (request) => {
        if (new URL(request.url()).pathname === '/api/vendors') {
            aborted.push(request.url());
        }
    });
    const vendor = selectSearch(page, 'Vendor');
    const firstAnswer = page.waitForResponse(
        (response) => new URL(response.url()).pathname === '/api/vendors',
    );
    await selectButton(page, 'Vendor').focus();
    await page.keyboard.press('Enter');
    await expect(vendor).toBeFocused();
    await vendor.pressSequentially('Lidl', { delay: 40 });
    await firstAnswer;
    await expectNoWcagViolations(page);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toContain('q=Lidl');

    await page.route('**/api/vendors?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await route.continue().catch(() => undefined);
    });
    await vendor.pressSequentially(' P');
    await expect.poll(() => searches.length).toBe(2);
    await vendor.pressSequentially('L');
    await expect.poll(() => searches.length).toBe(3);
    await expect.poll(() => aborted.length).toBe(1);
    expect(aborted[0]).toContain('q=Lidl+P&');
    expect(searches[2]).toContain('q=Lidl+PL&');
    // While the search runs the list says so, and the open list passes axe.
    await expect(page.getByRole('status').filter({ hasText: 'Searching…' })).toBeVisible();
    await expectNoWcagViolations(page);
});

test('a failed vendor search is reported in the open list, which passes axe', async ({ page }) => {
    await openDocument(page, await apiUpload(page, pngFile()));
    await page.route('**/api/vendors?*', (route) => route.abort('connectionfailed'));
    await searchIn(page, 'Vendor', 'Orlen');
    await expect(
        page.getByRole('status').filter({ hasText: 'Cannot reach the server.' }),
    ).toBeVisible();
    await expect(page.getByText('No vendor matches.')).toBeVisible();
    await expectNoWcagViolations(page);
});

test('a new vendor needs a valid NIP and completes the document', async ({ page }) => {
    const file = pngFile();
    await openDocument(page, await apiUpload(page, file));
    const name = uniqueName('Hurtownia', 'pl');
    await searchIn(page, 'Vendor', name);
    await expect(page.getByText('No vendor matches.')).toBeVisible();
    await expectNoWcagViolations(page);
    // The first Escape empties the search, the second closes the list.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(selectButton(page, 'Vendor')).toBeFocused();
    await page.getByRole('button', { name: 'New vendor' }).click();
    const group = page.getByRole('group', { name: 'New vendor' });
    await expect(group.getByLabel('Vendor name')).toHaveValue(name);
    await group.getByLabel('Tax ID (NIP)').fill(invalidNip());
    await group.getByRole('button', { name: 'Save vendor' }).click();
    await expect(group.getByLabel('Tax ID (NIP)')).toHaveAttribute('aria-invalid', 'true');
    await expect(group.getByLabel('Tax ID (NIP)')).toBeFocused();
    await expectNoWcagViolations(page);

    const nip = validNip();
    await group.getByLabel('Tax ID (NIP)').fill(nip);
    await group.getByRole('button', { name: 'Save vendor' }).click();
    await expect(selectButton(page, 'Vendor')).toContainText(name);
    await amountField(page).fill('40.00');
    await detailsForm(page).getByLabel('Expense date').fill('2026-11-01');
    await chooseCategory(page, 'Paliwo', 'Paliwo — Transport (subcategory)');
    await saveDetails(page);

    await openDocuments(page);
    await expect(await revealEntry(page, file.name)).toContainText(name);
});

test('view and download serve the stored bytes with the cookie only', async ({ page, context }) => {
    const file = pngFile();
    const id = await apiUpload(page, file);
    const fileRequests: { cookie: string; authorization: string | undefined; url: string }[] = [];
    context.on('request', async (request) => {
        if (new URL(request.url()).pathname.startsWith(`${DOCUMENTS_API}/${id}/file`)) {
            const headers = await request.allHeaders();
            fileRequests.push({
                cookie: headers['cookie'] ?? '',
                authorization: headers['authorization'],
                url: request.url(),
            });
        }
    });
    await openDocument(page, id);

    const popup = context.waitForEvent('page');
    await page.getByRole('link', { name: 'View file (opens in a new tab)' }).click();
    const viewer = await popup;
    const viewed = await viewer.request.get(viewer.url());
    expect(viewed.status()).toBe(200);
    expect(viewed.headers()['content-type']).toContain('image/png');
    await viewer.close();

    const downloading = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download file' }).click();
    const download = await downloading;
    expect(Buffer.compare(await readFile(await download.path()), file.buffer)).toBe(0);

    expect((await sessionCookie(context))?.httpOnly).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain(SESSION_COOKIE);
    expect(fileRequests.length).toBeGreaterThan(0);
    for (const request of fileRequests) {
        expect(request.cookie).toContain(SESSION_COOKIE);
        expect(request.authorization).toBeUndefined();
        expect(request.url).not.toMatch(/token|jwt/i);
    }
});

test('a second submit while saving sends no second request, a failed save can be retried', async ({
    page,
}) => {
    const vendor = uniqueName('Zabka', 'pl');
    await apiCreateVendor(page, vendor);
    await openDocument(page, await apiUpload(page, pngFile()));
    await fillDetails(page, '7.00', 'PLN', vendor);
    let puts = 0;
    page.on('request', (request) => {
        if (request.method() === 'PUT' && isDetailsPut(new URL(request.url()))) {
            puts += 1;
        }
    });

    await page.route(isDetailsPut, (route) => route.abort('connectionfailed'));
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await expect(detailsForm(page).getByRole('alert')).toBeVisible();
    await page.unroute(isDetailsPut);

    await page.route(isDetailsPut, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await route.continue();
    });
    puts = 0;
    await amountField(page).press('Enter');
    await amountField(page).press('Enter');
    await expect(page.getByText('Details saved.')).toBeVisible();
    expect(puts).toBe(1);
});
