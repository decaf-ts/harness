import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4362 session-panel `session-activity` activities runner (DECAF-895).
 *
 * Two servers come up, mirroring the session-panel journey:
 *  - `harness-mock-server.mjs` boots the REAL compiled harness server with the
 *    deterministic mock LLM provider, so the chat session is real and the panel
 *    streams from the durable log.
 *  - `harness-fixture-server.mjs` serves the built Angular client from
 *    `dist/client/browser`; the spec points the client at the API origin through
 *    `HARNESS_API_BASE_URL` and intercepts the contribution catalog itself.
 *
 * Dedicated ports keep this gate independent of the other Playwright runners in
 * the shared harness workspace.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const API_PORT = Number(process.env.HARNESS_MOCK_PORT ?? 3092);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4286);

export default defineConfig({
  testDir: ".",
  testMatch: "**/session-activities.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4362",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${STATIC_PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/e2e/harness-mock-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/sessions`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_MOCK_PORT: String(API_PORT),
        HARNESS_STATIC_PORT: String(STATIC_PORT),
      },
    },
    {
      command: "node tests/e2e/harness-fixture-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${STATIC_PORT}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_FIXTURE_PORT: String(STATIC_PORT),
      },
    },
  ],
});
