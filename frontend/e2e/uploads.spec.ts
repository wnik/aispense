import { expect, test, type Page, type Request, type Route } from '@playwright/test';
import {
    chooseFiles,
    DOCUMENTS_API,
    dropFiles,
    expectNoUploadWithin,
    fileProgress,
    jpegFile,
    MAX_FILE_BYTES,
    openDocuments,
    pdfFile,
    pngFile,
    pngOfSize,
    revealEntry,
    textNamedPng,
    totalProgress,
    uploadPanel,
    apiDocumentCount,
    mainNavigationLink,
} from './document-helpers';
import { expectNoWcagViolations, heading, signIn, tabTo } from './helpers';

// Uploading documents in the background: the drop zone, client checks, the progress panel,
// retries of transient failures and the idempotency key. The API and database are real; a
// fault the real stack cannot produce on demand (a dropped answer, a 500, a 429) is injected
// in the browser on the real request.

const UPLOAD_ROUTE = `**${DOCUMENTS_API}`;

async function expectDone(page: Page, fileName: string): Promise<void> {
    await expect(fileProgress(page, fileName)).toHaveAttribute('aria-valuetext', 'Done', {
        timeout: 30_000,
    });
}

/** Routes upload requests of `fileName` (by its multipart body) to `handle`; others pass. */
async function onUploadOf(
    page: Page,
    fileName: string,
    handle: (route: Route, attempt: number, request: Request) => Promise<void>,
): Promise<Request[]> {
    const seen: Request[] = [];
    await page.route(UPLOAD_ROUTE, async (route) => {
        const request = route.request();
        const isTarget =
            request.method() === 'POST' && (request.postDataBuffer()?.includes(fileName) ?? false);
        if (!isTarget) {
            // fallback, not continue: an earlier handler (another file's) may still apply.
            await route.fallback();
            return;
        }
        seen.push(request);
        await handle(route, seen.length, request);
    });
    return seen;
}

test.beforeEach(async ({ page }) => {
    await signIn(page);
    await openDocuments(page);
});

test('a JPEG, a PNG and a PDF upload in the background and become drafts', async ({ page }) => {
    const files = [jpegFile(), pngFile(), pdfFile()];
    await chooseFiles(page, files);

    for (const { name } of files) {
        await expectDone(page, name);
    }
    await expect(totalProgress(page)).toHaveAttribute('aria-valuetext', '3 of 3 uploaded');
    await page.reload();
    for (const { name } of files) {
        const entry = await revealEntry(page, name);
        await expect(entry.getByText('Details missing')).toBeVisible();
        await expect(entry.getByRole('link', { name: `Complete details: ${name}` })).toBeVisible();
    }
});

test('the kind defaults to receipt; invoice and bill are recorded as chosen', async ({ page }) => {
    const kind = page.getByLabel('Kind of the next files');
    await expect(kind).toHaveValue('receipt');
    const invoice = pdfFile();
    await kind.selectOption('invoice');
    await chooseFiles(page, [invoice]);
    await expectDone(page, invoice.name);
    const bill = pngFile();
    await kind.selectOption('bill');
    await chooseFiles(page, [bill]);
    await expectDone(page, bill.name);

    await page.reload();
    await expect(await revealEntry(page, invoice.name)).toContainText('Invoice');
    await expect(await revealEntry(page, bill.name)).toContainText('Bill');
});

test('a mixed selection reports each invalid file and uploads the valid ones', async ({ page }) => {
    const valid = pngFile();
    const tooLarge = pngOfSize(MAX_FILE_BYTES + 512 * 1024);
    const notAnImage = textNamedPng();
    const sentNames: string[] = [];
    page.on('request', (request) => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === DOCUMENTS_API) {
            sentNames.push(request.postDataBuffer()?.toString('latin1').slice(0, 400) ?? '');
        }
    });

    await chooseFiles(page, [valid, tooLarge, notAnImage]);

    await expect(fileProgress(page, tooLarge.name)).toHaveAttribute('aria-valuetext', 'Refused');
    await expect(uploadPanel(page).getByText('File too large: the limit is 10 MB.')).toBeVisible();
    await expect(fileProgress(page, notAnImage.name)).toHaveAttribute('aria-valuetext', 'Refused');
    await expect(uploadPanel(page).getByText('Not a JPEG, PNG or PDF file.')).toBeVisible();
    await expectDone(page, valid.name);
    await expect(uploadPanel(page).getByRole('status')).toContainText(
        '1 of 3 uploaded, 0 in progress, 0 failed, 2 refused.',
    );
    expect(sentNames.some((body) => body.includes(tooLarge.name))).toBe(false);
    expect(sentNames.some((body) => body.includes(notAnImage.name))).toBe(false);
    await expectNoWcagViolations(page);
});

test('a file of exactly 10 MB uploads through the real stack', async ({ page }) => {
    const limitSized = pngOfSize(MAX_FILE_BYTES);
    await chooseFiles(page, [limitSized]);
    await expectDone(page, limitSized.name);
});

test('answers that refuse a file are shown on it and never retried', async ({ page }) => {
    const tooLarge = pngFile();
    const refused = pngFile();
    const tooLargeAttempts = await onUploadOf(page, tooLarge.name, (route) =>
        route.fulfill({ status: 413, body: '<html>413 Request Entity Too Large</html>' }),
    );
    const refusedAttempts = await onUploadOf(page, refused.name, (route) =>
        route.fulfill({
            status: 422,
            json: { code: 'validation_failed', message: 'Invalid.', violations: [] },
        }),
    );
    await chooseFiles(page, [tooLarge]);
    await expect(fileProgress(page, tooLarge.name)).toHaveAttribute('aria-valuetext', 'Refused');
    await chooseFiles(page, [refused]);
    await expect(fileProgress(page, refused.name)).toHaveAttribute('aria-valuetext', 'Refused');

    await expect(uploadPanel(page).getByText('File too large: the limit is 10 MB.')).toBeVisible();
    await expect(uploadPanel(page).getByText('The server refused this file.')).toBeVisible();
    // The first retry would come after about 1 s.
    await expectNoUploadWithin(page, 2500, [tooLarge.name, refused.name]);
    expect(tooLargeAttempts).toHaveLength(1);
    expect(refusedAttempts).toHaveLength(1);
});

test('a network error, a 500 and a 429 are retried with the same key, then succeed', async ({
    page,
}) => {
    const file = pngFile();
    const sentAt: number[] = [];
    const attempts = await onUploadOf(page, file.name, async (route, attempt) => {
        sentAt.push(Date.now());
        if (attempt === 1) {
            await route.abort('connectionfailed');
        } else if (attempt === 2) {
            await route.fulfill({ status: 500, json: { code: 'server_error', message: 'Boom.' } });
        } else if (attempt === 3) {
            await route.fulfill({
                status: 429,
                headers: { 'Retry-After': '1' },
                json: { code: 'rate_limited', message: 'Slow down.' },
            });
        } else {
            await route.continue();
        }
    });
    await chooseFiles(page, [file]);

    await expect(fileProgress(page, file.name)).toHaveAttribute('aria-valuetext', /attempt 2 of 5/);
    await expectDone(page, file.name);
    expect(attempts).toHaveLength(4);
    const keys = new Set(attempts.map((request) => request.headers()['idempotency-key']));
    expect(keys.size).toBe(1);
    // Back-off: about 1 s, then about 2 s, then the 1 s the 429 asked for.
    const [first = 0, second = 0, third = 0, fourth = 0] = sentAt;
    expect(second - first).toBeGreaterThanOrEqual(700);
    expect(third - second).toBeGreaterThan(second - first);
    expect(fourth - third).toBeGreaterThanOrEqual(900);
});

test('a dropped first answer is retried with the same key and leaves exactly one document', async ({
    page,
}) => {
    const file = pngFile();
    const attempts = await onUploadOf(page, file.name, async (route, attempt) => {
        if (attempt === 1) {
            const response = await route.fetch();
            expect(response.status()).toBe(201);
            await route.abort('connectionreset');
            return;
        }
        await route.continue();
    });
    await chooseFiles(page, [file]);
    await expectDone(page, file.name);

    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.headers()['idempotency-key']).toBe(
        attempts[1]?.headers()['idempotency-key'],
    );
    expect(await apiDocumentCount(page, file.name)).toBe(1);
});

test('a file that keeps failing is marked failed after 5 attempts and can be retried', async ({
    page,
}) => {
    test.setTimeout(90_000);
    let isBroken = true;
    const file = pngFile();
    const attempts = await onUploadOf(page, file.name, async (route) => {
        await (isBroken ? route.abort('connectionfailed') : route.continue());
    });
    await chooseFiles(page, [file]);

    await expect(fileProgress(page, file.name)).toHaveAttribute('aria-valuetext', 'Failed', {
        timeout: 45_000,
    });
    expect(attempts).toHaveLength(5);
    await expect(
        uploadPanel(page).getByText(
            'Upload failed after several attempts (server or network problem).',
        ),
    ).toBeVisible();
    await expectNoWcagViolations(page);

    isBroken = false;
    await uploadPanel(page)
        .getByRole('button', { name: `Retry ${file.name}` })
        .click();
    await expectDone(page, file.name);
});

test('the panel stays and keeps counting across pages, by keyboard and accessibly', async ({
    page,
}) => {
    const slow = pngFile();
    const fast = pngFile();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await onUploadOf(page, slow.name, async (route) => {
        await held;
        await route.continue();
    });
    await chooseFiles(page, [slow, fast]);
    await expectDone(page, fast.name);

    await mainNavigationLink(page, 'Dashboard').click();
    await expect(heading(page, 'Dashboard')).toBeVisible();
    await expect(uploadPanel(page)).toBeVisible();
    await expect(totalProgress(page)).toHaveAttribute('aria-valuetext', '1 of 2 uploaded');
    await expect(uploadPanel(page).getByRole('status')).toBeAttached();
    await expectNoWcagViolations(page);

    release();
    await expect(totalProgress(page)).toHaveAttribute('aria-valuetext', '2 of 2 uploaded');
    await expect(uploadPanel(page).getByRole('status')).toContainText('2 of 2 uploaded');
    await tabTo(page, uploadPanel(page).getByRole('button', { name: 'Hide files' }), 40);
    await page.keyboard.press('Enter');
    await expect(
        uploadPanel(page).getByRole('grid', { name: 'Files in this upload' }),
    ).toBeHidden();
    await expect(uploadPanel(page).getByRole('button', { name: 'Show files' })).toHaveAttribute(
        'aria-expanded',
        'false',
    );
    await uploadPanel(page).getByRole('button', { name: 'Dismiss finished' }).click();
    await expect(uploadPanel(page)).toHaveCount(0);
});

test('dropping files on the upload area queues them', async ({ page }) => {
    const files = [pngFile(), pdfFile()];
    await dropFiles(page, files);
    for (const { name } of files) {
        await expectDone(page, name);
    }
});
