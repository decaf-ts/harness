import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4084 workflow-canvas a11y re-verification runner.
 *
 * Boots the REAL harness workflow server and serves a frozen copy of the built
 * Angular client (via HARNESS_CLIENT_ROOT) so the axe evidence is tied to a
 * single build identity. Covers light+dark at 1440x900 and 390x844.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_WORKFLOW_PORT ?? 3391);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4491);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4084-workflow-a11y.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4084",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/e2e/harness-workflow-live-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/workflows`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_WORKFLOW_PORT: String(API_PORT),
        HARNESS_STATIC_PORT: String(STATIC_PORT),
      },
    },
    {
      command: "node tests/e2e/harness-fixture-server.mjs",
      cwd: "../..",
      url: `${BASE_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_FIXTURE_PORT: String(STATIC_PORT),
        HARNESS_CLIENT_ROOT:
          process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
      },
    },
  ],
});
