import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4363 / SAA-4390 session auto-resume recovery-card runner (DECAF-895).
 *
 * Two servers come up, mirroring the session-panel journey:
 *  - `harness-mock-server.mjs` boots the REAL compiled harness server with the
 *    deterministic mock LLM provider, so sessions and chat are real.
 *  - `harness-fixture-server.mjs` serves the built Angular client. Set
 *    `HARNESS_CLIENT_ROOT` to point at a frozen client build when the shared
 *    workspace is being rebuilt concurrently.
 *
 * The spec points the client at the API origin through `HARNESS_API_BASE_URL`
 * and answers the optional `session-auto-resume` plugin status/view/decide/
 * stream routes itself, so the UI gate is exercised without depending on the
 * plugin being allowlisted in the shared mock server. The real plugin contract
 * is covered by `tests/integration/server/session-auto-resume-plugin.test.ts`.
 *
 * Dedicated ports keep this gate independent of the other Playwright runners.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const API_PORT = Number(process.env.HARNESS_RECOVERY_API_PORT ?? 3096);
const STATIC_PORT = Number(process.env.HARNESS_RECOVERY_STATIC_PORT ?? 4290);

export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4390-recovery-card.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4390",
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
