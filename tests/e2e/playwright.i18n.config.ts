import { defineConfig, devices } from "@playwright/test";

/**
 * Mandatory UI i18n screenshot runner.
 *
 * Normal mode (default): i18n enabled, plain-view user-guide screenshots for
 * every scenario in English and Portuguese, light and dark.
 * Report mode: `UI_REPORT_MODE=true` plus a pre-bootstrap
 * `globalThis.DECAF__I18N__ENABLED=false` injected by the spec, producing
 * bordered/numbered localization screenshots plus `report/mapping.json`.
 *
 * Playwright is not a harness devDependency yet; the workspace resolves it from
 * the sibling for-angular install (see the issue's dependency note) or from a
 * tracked install once the scaffold owner adds it.
 */
const PORT = Number(process.env.HARNESS_FIXTURE_PORT ?? 4280);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.e2e.ts",
  // The real-backend creator seam boots its own server via
  // `playwright.real-backend.config.ts`; never run it against this fixture host.
  testIgnore: "**/*.real-backend.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/e2e/harness-fixture-server.mjs",
    cwd: "../..",
    url: `${BASE_URL}/health`,
    reuseExistingServer: true,
    timeout: 30_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
