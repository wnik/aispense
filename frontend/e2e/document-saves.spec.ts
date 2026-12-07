import { expect, test, type Page, type Request, type Response } from '@playwright/test';
import {
    apiCreateVendor,
    apiUpload,
    detailsForm,
    DOCUMENTS_API,
    entryLink,
    openDocument,
    pngFile,
    revealEntry,
    uniqueName,
} from './document-helpers';
import { amountField, extrasForm, fillDetails, openMoreDetails } from './form-helpers';
import { expectNoWcagViolations, signIn } from './helpers';

// Saves on the document page go out one at a time in the order the user made them: two
// sections saved at once, quick kind changes, and an answer arriving after another document
// was opened. The real requests are only delayed or held, never answered by the test.

interface SaveEvent {
    readonly kind: 'request' | 'response';
    readonly method: string;
    readonly body: string | null;
}

/** Whether `url` addresses document `id` itself or its details (the saves of the page). */
function isSaveOf(id: string, url: URL): boolean {
    return (
        url.pathname === `${DOCUMENTS_API}/${id}` ||
        url.pathname.startsWith(`${DOCUMENTS_API}/${id}/details`)
    );
}

function isWrite(method: string): boolean {
    return method === 'PUT' || method === 'PATCH';
}

/** Records every save request of document `id` and its answer, in the order they happen. */
function recordSaves(page: Page, id: string): SaveEvent[] {
    const events: SaveEvent[] = [];
    const matches = (request: Request): boolean =>
        isWrite(request.method()) && isSaveOf(id, new URL(request.url()));
    page.on('request', (request) => {
        if (matches(request)) {
            events.push({ kind: 'request', method: request.method(), body: request.postData() });
        }
    });
    page.on('response', (response: Response) => {
        if (matches(response.request())) {
            events.push({ kind: 'response', method: response.request().method(), body: null });
        }
    });
    return events;
}

/** Delays every `method` save of document `id` by `ms` before it reaches the server. */
async function delaySaves(page: Page, id: string, method: string, ms: number): Promise<void> {
    await page.route(
        (url) => isSaveOf(id, url),
        async (route) => {
            if (route.request().method() === method) {
                await new Promise((resolve) => setTimeout(resolve, ms));
            }
            await route.fallback();
        },
    );
}

async function documentJson(page: Page, id: string): Promise<Record<string, unknown>> {
    const response = await page.request.get(`${DOCUMENTS_API}/${id}`);
    expect(response.status()).toBe(200);
    return (await response.json()) as Record<string, unknown>;
}

test.beforeEach(async ({ page }) => {
    await signIn(page);
});

test('two sections saved at once are sent in order and both are kept', async ({ page }) => {
    const vendor = uniqueName('Orlen', 'pl');
    await apiCreateVendor(page, vendor);
    const id = await apiUpload(page, pngFile());
    await openDocument(page, id);
    await delaySaves(page, id, 'PUT', 1500);
    const events = recordSaves(page, id);

    await fillDetails(page, '61.20', 'PLN', vendor);
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await openMoreDetails(page);
    await extrasForm(page).getByLabel('Document number').fill('PAR/2026/0117');
    const saveExtras = extrasForm(page).getByRole('button', { name: 'Save more details' });
    await expect(saveExtras).toBeEnabled();
    await saveExtras.click();

    await expect(page.getByText('Details saved.', { exact: true })).toBeVisible();
    await expect(page.getByText('More details saved.', { exact: true })).toBeVisible();
    expect(events.map(({ kind, method }) => `${method} ${kind}`)).toEqual([
        'PUT request',
        'PUT response',
        'PATCH request',
        'PATCH response',
    ]);
    await expectNoWcagViolations(page);

    await page.reload();
    await expect(amountField(page)).toHaveValue('61.20');
    await expect(page.getByText('Complete', { exact: true })).toBeVisible();
    await openMoreDetails(page);
    await expect(extrasForm(page).getByLabel('Document number')).toHaveValue('PAR/2026/0117');
});

test('quick kind changes are saved in order and the last one wins', async ({ page }) => {
    const id = await apiUpload(page, pngFile());
    await openDocument(page, id);
    await delaySaves(page, id, 'PATCH', 1000);
    const events = recordSaves(page, id);
    const kind = page.getByLabel('Kind');

    const kindSaved = page.getByText('Kind saved.', { exact: true });

    await kind.selectOption('invoice');
    await kind.selectOption('bill');
    await expect(kind).toHaveValue('bill');
    // The second change is only sent once the first is answered: by then the answer to the
    // older change must not have settled the kind as saved, nor moved the select back.
    await expect.poll(() => events.length).toBe(3);
    await expect(kindSaved).toHaveCount(0);
    await expect(kind).toHaveValue('bill');
    await expect(kindSaved).toBeVisible();
    await expect.poll(() => events.length).toBe(4);
    expect(events.map(({ kind: event }) => event)).toEqual([
        'request',
        'response',
        'request',
        'response',
    ]);
    const kinds = events
        .filter((event) => event.kind === 'request')
        .map((event) => (JSON.parse(event.body ?? '{}') as { kind?: string }).kind);
    expect(kinds).toEqual(['invoice', 'bill']);
    await expect(kind).toHaveValue('bill');
    await expectNoWcagViolations(page);

    await page.reload();
    await expect(page.getByLabel('Kind')).toHaveValue('bill');
    expect((await documentJson(page, id))['kind']).toBe('bill');
});

test('a document reopened while its save is running shows the saved details', async ({ page }) => {
    const vendor = uniqueName('Biedronka', 'pl');
    await apiCreateVendor(page, vendor);
    const file = pngFile();
    const id = await apiUpload(page, file);
    await openDocument(page, id);
    await delaySaves(page, id, 'PUT', 1500);
    const events = recordSaves(page, id);

    await fillDetails(page, '42.75', 'PLN', vendor);
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();
    await expect.poll(() => events.length).toBe(1);
    await page.getByRole('link', { name: 'Back to Documents' }).click();
    await expect(page.getByText('Loading documents…')).toHaveCount(0);
    await revealEntry(page, file.name);
    await entryLink(page, file.name).click();

    await expect(page.getByRole('heading', { level: 2, name: file.name })).toBeVisible();
    await expect(amountField(page)).toHaveValue('42.75');
    await expect(page.getByText('Complete', { exact: true })).toBeVisible();
    expect(events.map(({ kind }) => kind)).toEqual(['request', 'response']);
    expect((await documentJson(page, id))['amount']).toBe('42.75');
    await expectNoWcagViolations(page);
});

test('an answer arriving after another document was opened stays with its own document', async ({
    page,
}) => {
    const vendor = uniqueName('Lidl', 'pl');
    await apiCreateVendor(page, vendor);
    const first = pngFile();
    const second = pngFile();
    const firstId = await apiUpload(page, first);
    const secondId = await apiUpload(page, second);
    await openDocument(page, firstId);
    await fillDetails(page, '18.30', 'PLN', vendor);

    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route(
        (url) => url.pathname === `${DOCUMENTS_API}/${firstId}/details`,
        async (route) => {
            await held;
            await route.continue();
        },
    );
    const answered = page.waitForResponse(
        (response) => new URL(response.url()).pathname === `${DOCUMENTS_API}/${firstId}/details`,
    );
    await detailsForm(page).getByRole('button', { name: 'Save details' }).click();

    // In-app navigation keeps the running save; a reload would end it.
    await page.getByRole('link', { name: 'Back to Documents' }).click();
    await expect(page.getByText('Loading documents…')).toHaveCount(0);
    await revealEntry(page, second.name);
    await entryLink(page, second.name).click();
    await expect(page.getByRole('heading', { level: 2, name: second.name })).toBeVisible();
    release();
    expect((await answered).status()).toBe(200);

    await expect(page.getByRole('heading', { level: 2, name: second.name })).toBeVisible();
    await expect(amountField(page)).toHaveValue('');
    await expect(page.getByText('Details missing', { exact: true })).toBeVisible();
    await expect(page.getByText('Details saved.', { exact: true })).toHaveCount(0);
    expect((await documentJson(page, firstId))['status']).toBe('complete');
    expect((await documentJson(page, secondId))['status']).toBe('details_missing');

    await page.getByLabel('Kind').selectOption('invoice');
    await expect(page.getByText('Kind saved.')).toBeVisible();
    expect((await documentJson(page, secondId))['kind']).toBe('invoice');
    expect((await documentJson(page, firstId))['kind']).toBe('receipt');
    await expectNoWcagViolations(page);
});
