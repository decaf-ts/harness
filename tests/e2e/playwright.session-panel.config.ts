import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 6.4 session-panel journey runner (SAA-2714).
 *
 * Two servers come up:
 *  - `harness-mock-server.mjs` boots the REAL compiled harness server with the
 *    deterministic mock LLM provider, so the journey drives one real agent turn
 *    (agent loop + durable log + `/sessions/:id/stream` SSE) with no network
 *    model call.
 *  - `harness-fixture-server.mjs` serves the built Angular client from
 *    `dist/client/browser` as static files only; the client is pointed at the
 *    real API origin through the spec's `HARNESS_API_BASE_URL` init script.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_MOCK_PORT ?? 3091);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4285);

export default defineConfig({
  testDir: ".",
  testMatch: "**/session-panel-journey.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-session-panel",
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
