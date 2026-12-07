import { expect, type Locator, type Page } from '@playwright/test';

// Finding entries in the virtualised Documents list, newest first, across "Load more" pages.

/** How long `revealEntry` keeps searching, pass after pass, for an entry still arriving. */
const REVEAL_TIMEOUT_MS = 30_000;

export function documentList(page: Page): Locator {
    return page.getByRole('grid', { name: 'Documents' });
}

/** The link of a list entry: "Complete details: <file>" for drafts, "Open: <file>" otherwise. */
export function entryLink(page: Page, fileName: string): Locator {
    return documentList(page).getByRole('link', {
        name: new RegExp(`: ${escapeRegExp(fileName)}$`),
    });
}

/** A list entry: a row named after its file. */
export function entryRow(page: Page, fileName: string): Locator {
    return documentList(page).getByRole('row', { name: fileName, exact: true });
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Scrolls the virtualised list from the top (and loads more pages) until the entry of
 * `fileName` is in the DOM; other tests add documents in parallel, so it need not be the first
 * row. A refresh may put a newer first page above a running pass, so a pass that reaches the
 * end of the list starts again from the top.
 */
export async function revealEntry(page: Page, fileName: string): Promise<Locator> {
    const deadline = Date.now() + REVEAL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (await scanForEntry(page, fileName)) {
            return entryRow(page, fileName);
        }
    }
    throw new Error(`No list entry for ${fileName}`);
}

/** One pass from the top to the end of the list; true once the entry is in view. */
async function scanForEntry(page: Page, fileName: string): Promise<boolean> {
    const link = entryLink(page, fileName);
    const list = documentList(page);
    const more = page.getByRole('button', { name: 'Load more' });
    // Newest first: search downwards from the top, wherever an earlier search left the list.
    await list.evaluate((element) => {
        element.scrollTo(0, 0);
    });
    for (let step = 0; step < 200; step += 1) {
        // The virtualiser may unmount the row again while it scrolls; then the loop goes on.
        const isShown = await link
            .waitFor({ state: 'attached', timeout: 250 })
            .then(async () => link.scrollIntoViewIfNeeded({ timeout: 1000 }))
            .then(
                () => true,
                () => false,
            );
        if (isShown) {
            return true;
        }
        const atEnd = await list.evaluate((element) => {
            element.scrollBy(0, element.clientHeight / 2);
            return element.scrollTop + element.clientHeight >= element.scrollHeight - 2;
        });
        if (atEnd && (await more.count()) === 0) {
            return false;
        }
        if (atEnd) {
            await more.click();
            await expect(page.getByRole('button', { name: 'Loading more…' })).toHaveCount(0);
        }
    }
    return false;
}
