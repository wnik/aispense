import { randomUUID } from 'node:crypto';
import { expect, type APIResponse, type Locator, type Page } from '@playwright/test';
import { heading } from './helpers';

export { documentList, entryLink, entryRow, revealEntry } from './list-helpers';

// Shared steps of the document-upload specs. Every test makes its own documents with unique
// file names (through the UI or the real API with the browser's session cookie), so the specs
// run in parallel against the one e2e user.

export const DOCUMENTS_API = '/api/documents';
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const UPLOAD_CONCURRENCY = 3;

export interface FilePayload {
    name: string;
    mimeType: string;
    buffer: Buffer;
}

export type Kind = 'receipt' | 'invoice' | 'bill';

const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
);
const JPEG = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP////////////////////////////////////////////////' +
        '//////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n', 'latin1');

/** A file name no other test uses, e.g. "receipt-3f9a1c2e.png". */
export function uniqueName(prefix: string, extension: string): string {
    return `${prefix}-${randomUUID().slice(0, 8)}.${extension}`;
}

export function pngFile(name = uniqueName('receipt', 'png')): FilePayload {
    return { name, mimeType: 'image/png', buffer: PNG };
}

export function jpegFile(name = uniqueName('receipt', 'jpg')): FilePayload {
    return { name, mimeType: 'image/jpeg', buffer: JPEG };
}

export function pdfFile(name = uniqueName('invoice', 'pdf')): FilePayload {
    return { name, mimeType: 'application/pdf', buffer: PDF };
}

/** A real PNG padded to `bytes` (the bytes after IEND are ignored by readers). */
export function pngOfSize(bytes: number, name = uniqueName('large', 'png')): FilePayload {
    return {
        name,
        mimeType: 'image/png',
        buffer: Buffer.concat([PNG, Buffer.alloc(bytes - PNG.length)]),
    };
}

/** Plain text pretending to be a PNG by its name. */
export function textNamedPng(name = uniqueName('notes', 'png')): FilePayload {
    return { name, mimeType: 'image/png', buffer: Buffer.from('just some text, not an image') };
}

export function manyPngs(count: number, prefix: string): FilePayload[] {
    const batch = randomUUID().slice(0, 6);
    return Array.from({ length: count }, (_, index) =>
        pngFile(`${prefix}-${batch}-${String(index + 1).padStart(3, '0')}.png`),
    );
}

/** Sends a request again while the server answers 429, waiting as Retry-After asks. */
export async function withRateLimitRetry(send: () => Promise<APIResponse>): Promise<APIResponse> {
    for (let attempt = 1; ; attempt += 1) {
        const response = await send();
        if (response.status() !== 429 || attempt >= 10) {
            return response;
        }
        const seconds = Number(response.headers()['retry-after'] ?? '1');
        await new Promise((resolve) => setTimeout(resolve, Math.max(seconds, 1) * 1000));
    }
}

/** Uploads a file through the real API with the page's session; returns the document id. */
export async function apiUpload(
    page: Page,
    file: FilePayload,
    kind: Kind = 'receipt',
): Promise<string> {
    const key = randomUUID();
    const response = await withRateLimitRetry(() =>
        page.request.post(DOCUMENTS_API, {
            headers: { 'Idempotency-Key': key },
            multipart: { file, kind },
        }),
    );
    expect(response.status()).toBe(201);
    const body = (await response.json()) as { id: string };
    return body.id;
}

export async function apiCreateVendor(page: Page, name: string, taxId?: string): Promise<string> {
    const response = await withRateLimitRetry(() =>
        page.request.post('/api/vendors', {
            data: { name, ...(taxId === undefined ? {} : { taxId }) },
        }),
    );
    expect([200, 201]).toContain(response.status());
    return ((await response.json()) as { id: string }).id;
}

interface CategoryJson {
    id: string;
    name: string;
    system: boolean;
}

/** The id of a system category by its stored name, e.g. "fuel". */
export async function apiSystemCategoryId(page: Page, name: string): Promise<string> {
    const response = await page.request.get('/api/categories');
    expect(response.status()).toBe(200);
    const { items } = (await response.json()) as { items: CategoryJson[] };
    const found = items.find((category) => category.system && category.name === name);
    expect(found).toBeDefined();
    return found?.id ?? '';
}

export interface DetailsJson {
    amount: string;
    currency: string;
    expenseDate: string;
    vendorId: string;
    categoryId: string;
}

export async function apiComplete(page: Page, id: string, details: DetailsJson): Promise<void> {
    const response = await page.request.put(`${DOCUMENTS_API}/${id}/details`, { data: details });
    expect(response.status()).toBe(200);
}

/** A document completed through the API: a vendor named `vendor`, category groceries. */
export async function apiCompleteDocument(
    page: Page,
    file: FilePayload,
    vendor: string,
    amount = '12.50',
): Promise<string> {
    const id = await apiUpload(page, file);
    await apiComplete(page, id, {
        amount,
        currency: 'PLN',
        expenseDate: '2026-11-20',
        vendorId: await apiCreateVendor(page, vendor),
        categoryId: await apiSystemCategoryId(page, 'groceries'),
    });
    return id;
}

export async function apiDocumentCount(page: Page, fileName: string): Promise<number> {
    let cursor: string | null = null;
    let count = 0;
    do {
        const query: string = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
        const response = await page.request.get(`${DOCUMENTS_API}?limit=100${query}`);
        const body = (await response.json()) as {
            items: { fileName: string }[];
            nextCursor: string | null;
        };
        count += body.items.filter((item) => item.fileName === fileName).length;
        cursor = body.nextCursor;
    } while (cursor !== null);
    return count;
}

export function mainNavigationLink(page: Page, name: string): Locator {
    return page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
}

export async function openDocuments(page: Page): Promise<void> {
    await mainNavigationLink(page, 'Documents').click();
    await expect(heading(page, 'Documents')).toBeVisible();
    await expect(page.getByText('Loading documents…')).toHaveCount(0);
}

export function detailsForm(page: Page): Locator {
    return page.getByRole('form', { name: 'Expense details' });
}

/**
 * The button of a searchable select in the details form. Its name is the chosen value (or the
 * placeholder) followed by the field label, e.g. "Paliwo — Transport Category".
 */
export function selectButton(page: Page, label: string): Locator {
    return detailsForm(page).getByRole('button', { name: new RegExp(` ${label}$`) });
}

export function categoryField(page: Page): Locator {
    return selectButton(page, 'Category');
}

/** The search field in the open list of a searchable select. */
export function selectSearch(page: Page, label: string): Locator {
    return page.getByRole('searchbox', { name: `Search ${label}` });
}

/** Opens a searchable select by pointer and types into its search field key by key. */
export async function searchIn(page: Page, label: string, text: string): Promise<void> {
    await selectButton(page, label).click();
    await expect(selectSearch(page, label)).toBeFocused();
    await selectSearch(page, label).pressSequentially(text);
}

/** Searches the categories as a person does and picks the option. */
export async function chooseCategory(page: Page, search: string, option: string): Promise<void> {
    await searchIn(page, 'Category', search);
    await page.getByRole('option', { name: option }).click();
}

/** Searches the vendors and picks the vendor by its name. */
export async function chooseVendor(page: Page, name: string): Promise<void> {
    await searchIn(page, 'Vendor', name);
    await page.getByRole('option', { name, exact: true }).click();
    await expect(selectButton(page, 'Vendor')).toContainText(name);
}

/** Opens a document's page straight from its address. */
export async function openDocument(page: Page, id: string): Promise<void> {
    await page.goto(`/documents/${id}`);
    await expect(heading(page, 'Document')).toBeVisible();
    await expect(page.getByText('Loading the document…')).toHaveCount(0);
}

export function uploadPanel(page: Page): Locator {
    return page.getByRole('region', { name: 'Uploads' });
}

/** A file's row progress bar in the panel, named after the file. */
export function fileProgress(page: Page, fileName: string): Locator {
    return uploadPanel(page).getByRole('progressbar', { name: fileName, exact: true });
}

export function totalProgress(page: Page): Locator {
    return uploadPanel(page).getByRole('progressbar', { name: 'All uploads' });
}

/** Opens the native picker with the keyboard and chooses `files`. */
export async function chooseFiles(page: Page, files: FilePayload[]): Promise<void> {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose files' }).focus();
    await page.keyboard.press('Enter');
    await (await chooser).setFiles(files);
}

/** Drops `files` on the upload area as a pointer drag and drop would. */
export async function dropFiles(page: Page, files: FilePayload[]): Promise<void> {
    const encoded = files.map(({ name, mimeType, buffer }) => ({
        name,
        mimeType,
        base64: buffer.toString('base64'),
    }));
    const dataTransfer = await page.evaluateHandle((list) => {
        const transfer = new DataTransfer();
        for (const { name, mimeType, base64 } of list) {
            const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
            transfer.items.add(new File([bytes], name, { type: mimeType }));
        }
        return transfer;
    }, encoded);
    const zone = page.getByRole('region', { name: 'Upload documents' });
    await zone.dispatchEvent('dragover', { dataTransfer });
    await zone.dispatchEvent('drop', { dataTransfer });
}

function isUpload(method: string, url: string): boolean {
    return method === 'POST' && new URL(url).pathname === DOCUMENTS_API;
}

/**
 * Proves that the browser sends no upload request (of a file named in `fileNames`, or any)
 * during `ms`: waiting for such a request must time out.
 */
export async function expectNoUploadWithin(
    page: Page,
    ms: number,
    fileNames: readonly string[] = [],
): Promise<void> {
    const sent = page.waitForRequest(
        (request) =>
            isUpload(request.method(), request.url()) &&
            (fileNames.length === 0 ||
                fileNames.some((name) => request.postDataBuffer()?.includes(name) ?? false)),
        { timeout: ms },
    );
    await expect(sent).rejects.toThrow(/Timeout/);
}

/** Counts the upload requests in flight in the browser and remembers the highest number. */
export function trackUploads(page: Page): {
    inFlight: () => number;
    peak: () => number;
    sent: () => number;
} {
    let inFlight = 0;
    let peak = 0;
    let sent = 0;
    page.on('request', (request) => {
        if (isUpload(request.method(), request.url())) {
            inFlight += 1;
            sent += 1;
            peak = Math.max(peak, inFlight);
        }
    });
    const settle = (request: { method: () => string; url: () => string }): void => {
        if (isUpload(request.method(), request.url())) {
            inFlight -= 1;
        }
    };
    page.on('requestfinished', settle);
    page.on('requestfailed', settle);
    return { inFlight: () => inFlight, peak: () => peak, sent: () => sent };
}
