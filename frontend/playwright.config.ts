import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against the real stack (docker-compose.e2e.yml): a browser, the Vite app,
// the Symfony API and MySQL. Nothing is mocked. Results, screenshots and traces go to
// E2E_REPORT_DIR, which the verifier points at docs/features/<feature>/evidence/e2e.
const reportDir = process.env['E2E_REPORT_DIR'] ?? 'e2e-report';
const BULK_SPEC = /bulk-uploads\.spec\.ts$/;
const ISOLATED_SPEC = /documents-isolated\.spec\.ts$/;

export default defineConfig({
    testDir: './e2e',
    fullyParallel: true,
    forbidOnly: true,
    retries: 0,
    reporter: [
        ['list'],
        ['html', { outputFolder: `${reportDir}/html`, open: 'never' }],
        ['junit', { outputFile: `${reportDir}/junit.xml` }],
    ],
    outputDir: `${reportDir}/artifacts`,
    use: {
        baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:5173',
        screenshot: 'on',
        trace: 'retain-on-failure',
    },
    // Specs that need the e2e user's upload rate limit or whole document list to themselves run
    // after the parallel ones, one test at a time: first the 100-file batches, then the specs
    // that delete every document.
    projects: [
        {
            name: 'chromium',
            use: { ...devices['Desktop Chrome'] },
            testIgnore: [BULK_SPEC, ISOLATED_SPEC],
        },
        {
            name: 'bulk',
            use: { ...devices['Desktop Chrome'] },
            testMatch: BULK_SPEC,
            fullyParallel: false,
            dependencies: ['chromium'],
        },
        {
            name: 'isolated',
            use: { ...devices['Desktop Chrome'] },
            testMatch: ISOLATED_SPEC,
            fullyParallel: false,
            dependencies: ['bulk'],
        },
    ],
});
