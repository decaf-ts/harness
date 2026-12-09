import { defineConfig, devices } from "@playwright/test";

/**
 * M5 extensions-surfaces runner (SAA-3396).
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`) as static files. The spec installs the layered
 * `extensions-api-mock` fixture under the `/harness-api` path prefix, so the
 * marketplace, creator console, inbox, and audit panels — plus the plugins-page
 * tab composability — are driven without a live server or model.
 *
 * A dedicated port keeps this gate independent of the other Playwright runners
 * in the shared harness workspace.
 *
 * `colorScheme: "light"` pins the OS preference so the shell's `system` scheme
 * starts light and the a11y regression suite can deterministically cycle to
 * light/dark through the theme control (SAA-3414).
 */
const PORT = Number(process.env.HARNESS_EXTENSIONS_PORT ?? 4311);

export default defineConfig({
  testDir: ".",
  testMatch: "**/extensions-surfaces.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-extensions",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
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
