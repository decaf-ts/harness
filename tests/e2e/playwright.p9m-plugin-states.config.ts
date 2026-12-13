import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3622 P9-M per-plugin enabled/disabled/README evidence runner.
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`); the spec layers a deterministic harness REST fixture
 * and replays each plugin's live catalogue captured by the P9-M integration
 * test in `workdocs/screenshots/p9m/live-catalogue.json`.
 */
const PORT = Number(process.env.HARNESS_P9M_STATES_PORT ?? 4345);

export default defineConfig({
  testDir: ".",
  testMatch: "**/p9m-plugin-states.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p9m-states",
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
