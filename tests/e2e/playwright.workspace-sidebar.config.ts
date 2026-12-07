import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 6.5 (UI-05) workspace-picker / sidebar / file-tree journey runner
 * (SAA-2729).
 *
 * Two servers come up:
 *  - `harness-mock-server.mjs` boots the REAL compiled harness server with the
 *    deterministic mock LLM provider and a RAM adapter, so the workspace
 *    registry, `/workspaces/*` REST surface and the confined workspace file
 *    routes are the production code with no network model call.
 *  - `harness-fixture-server.mjs` serves the built Angular client as static
 *    files; the spec points the client at the real API origin through its
 *    `HARNESS_API_BASE_URL` init script.
 *
 * Dedicated ports keep this gate independent of the other Playwright runners in
 * the shared harness workspace.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_WORKSPACE_API_PORT ?? 3097);
const STATIC_PORT = Number(process.env.HARNESS_WORKSPACE_STATIC_PORT ?? 4297);

export default defineConfig({
  testDir: ".",
  testMatch: "**/workspace-sidebar-journey.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-workspace-sidebar",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${STATIC_PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    permissions: ["clipboard-read", "clipboard-write"],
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
        HARNESS_CLIENT_ROOT:
          process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
      },
    },
  ],
});
