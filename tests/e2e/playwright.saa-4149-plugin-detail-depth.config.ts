import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4149 P9-A visual conformance re-run for the plugin README detail-depth
 * slice (Permissions / Changelog / Versions / Logs tabs).
 *
 * Serves a frozen copy of the built Angular client (HARNESS_CLIENT_ROOT) so a
 * concurrent rebuild in the shared workspace cannot change the artifact under
 * test, and mocks the harness REST surface per page.
 */
const PORT = Number(process.env.HARNESS_SAA4149_PORT ?? 4349);

export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4149-plugin-detail-depth.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 600_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4149",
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
      HARNESS_CLIENT_ROOT:
        process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
    },
  },
});
