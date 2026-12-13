import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3560 P6 all-plugin gating matrix runner.
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`) as static files and the spec layers a stateful,
 * per-plugin harness REST fixture under the `/harness-api` path prefix. Each
 * plugin is enabled/disabled through the real `/plugins` switch while the
 * fixture reflects the resulting contribution catalog, route guard, and
 * backend endpoint availability.
 */
const PORT = Number(process.env.HARNESS_P6_MATRIX_PORT ?? 4320);

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-plugin-matrix.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p6-plugin-matrix",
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
