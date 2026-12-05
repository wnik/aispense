import { expect, test, type Page } from '@playwright/test';
import { CURRENT_SESSION, CURRENT_USER, recordOrigins, SESSIONS } from './helpers';

// Swagger UI for the OpenAPI document, served by the API in dev only (the e2e stack runs the
// backend with APP_ENV=dev). It is a third-party developer tool, not a product page, so the
// product's axe checks do not apply to it.
const DOCS = '/api/docs';
const SPEC = '/api/docs/openapi.json';
const OPERATIONS = [
    ['POST', SESSIONS],
    ['DELETE', CURRENT_SESSION],
    ['GET', CURRENT_USER],
] as const;

/**
 * Matches the operation's expand button, named exactly like "post /api/sessions". Swagger UI
 * may put zero-width spaces before every "/" of a path; the pattern allows them.
 */
function operationName(method: string, path: string): RegExp {
    return new RegExp(`^${method}\\s+${path.replace(/\//g, '\\u200b?/')}$`, 'i');
}

/** Records every request that fails or answers an error status. */
function recordFailures(page: Page): string[] {
    const failures: string[] = [];
    page.on('requestfailed', (request) => failures.push(`${request.url()} failed`));
    page.on('response', (response) => {
        if (response.status() >= 400) {
            failures.push(`${response.url()} answered ${String(response.status())}`);
        }
    });
    return failures;
}

test.describe('api docs (dev only)', () => {
    test('Swagger UI lists every operation and loads only from the app origin', async ({
        page,
        baseURL,
    }) => {
        const failures = recordFailures(page);
        const origins = recordOrigins(page);

        await page.goto(DOCS);

        await expect(page).toHaveTitle('aispense API');
        for (const [method, path] of OPERATIONS) {
            await expect(
                page.getByRole('button', { name: operationName(method, path) }),
            ).toBeVisible();
        }
        expect(failures).toEqual([]);
        expect([...origins]).toEqual([new URL(baseURL ?? page.url()).origin]);
    });

    test('the spec the page loads is an OpenAPI 3.1 document', async ({ request }) => {
        const response = await request.get(SPEC);

        expect(response.status()).toBe(200);
        const spec: unknown = await response.json();
        expect(spec).toHaveProperty('openapi', expect.stringMatching(/^3\.1\./));
    });
});
