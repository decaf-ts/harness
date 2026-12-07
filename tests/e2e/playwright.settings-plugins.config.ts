import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 6.9 (UI-09) settings + plugin-manager verification runner (SAA-2785).
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`) as static files. The spec installs a hermetic
 * `page.route` fixture under the `/harness-api` path prefix (pointed at through
 * `HARNESS_API_BASE_URL`), so the settings round-trip, the secrets redaction
 * surface, and every plugin-manager state are driven without a live model or
 * the vendored upstream app.
 *
 * A dedicated port keeps this gate independent of the other Playwright runners
 * in the shared harness workspace.
 */
const PORT = Number(process.env.HARNESS_SETTINGS_PLUGINS_PORT ?? 4299);

export default defineConfig({
  testDir: ".",
  testMatch: "**/settings-plugins-ui.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-settings-plugins",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/e2e/harness-fixture-server.mjs",
    cwd: "../..",
    url: `http://127.0.0.1:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      HARNESS_FIXTURE_PORT: String(PORT),
      HARNESS_CLIENT_ROOT: process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
    },
  },
});
