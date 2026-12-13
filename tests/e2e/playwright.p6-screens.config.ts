import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3560 P6 missing-screens + per-knob screenshot runner.
 *
 * Serves the built Angular client through `harness-fixture-server.mjs` and
 * drives the stateful harness REST fixture for the Phase-2 screens that set 1 /
 * set 2 did not screenshot (workspaces light/dark, projects, studio agents,
 * providers dark, plugin detail readme/contributions/info, integrations, board,
 * populated usage/cost).
 */
const PORT = Number(process.env.HARNESS_P6_SCREENS_PORT ?? 4322);

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-p6-screens.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p6-screens",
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
