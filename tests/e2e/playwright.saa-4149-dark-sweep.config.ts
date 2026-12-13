import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4149 dark-mode regression sweep. Reuses the carried SAA-4105 16-route
 * sweep from `phase2-screens-set2.e2e.ts`, but pins `prefers-color-scheme:
 * dark` so the same routes are checked for console errors, duplicate ids and
 * horizontal overflow in the dark palette.
 *
 * Run with: --grep "16-route regression sweep"
 */
const PORT = Number(process.env.HARNESS_SAA4149_DARK_PORT ?? 4352);

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-screens-set2.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4149-dark",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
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
