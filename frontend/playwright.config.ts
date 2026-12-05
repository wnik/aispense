import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against the real stack (docker-compose.e2e.yml): a browser, the Vite app,
// the Symfony API and MySQL. Nothing is mocked. Results, screenshots and traces go to
// E2E_REPORT_DIR, which the verifier points at docs/features/<feature>/evidence/e2e.
const reportDir = process.env['E2E_REPORT_DIR'] ?? 'e2e-report';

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
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
