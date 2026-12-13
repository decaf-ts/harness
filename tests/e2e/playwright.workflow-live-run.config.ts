import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3631 workflow live-run e2e.
 *
 * Two servers come up:
 *  - `harness-workflow-live-server.mjs` boots the compiled REAL harness server
 *    (Nest workflow controller + WorkflowService executor + persisted event log
 *    + SSE stream) with the studio-workflows plugin enabled and the offline
 *    mock LLM provider. The only seam is prompt-marked pacing/error on the mock
 *    provider, so the spec can observe `running`, Cancel mid-run, and `failed`.
 *  - `harness-fixture-server.mjs` only serves the built Angular client from
 *    `dist/client/browser`; every API call is pointed at the real API origin
 *    through `HARNESS_API_BASE_URL`.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_WORKFLOW_PORT ?? 3093);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4313);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/workflow-live-run.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-workflow-live-run",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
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
