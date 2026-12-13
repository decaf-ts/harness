import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4385 rewind message-action e2e (F2 / SAA-4361).
 *
 * Three servers come up against the REAL compiled harness server:
 *  - enabled API  (`HARNESS_REWIND_ENABLED=1`) mounts
 *    `POST /sessions/:id/rewind`.
 *  - disabled API (`HARNESS_REWIND_ENABLED=0`) omits the plugin, so the route
 *    is unmounted and `isPluginEnabled("rewind")` is false.
 *  - a static-only host serves the BUILT Angular client
 *    (`/tmp/saa4385-client/browser`, a private copy of the freshly built
 *    `harness-client` bundle that carries the rewind UI). The spec points the
 *    client at whichever API origin the phase needs through
 *    `HARNESS_API_BASE_URL`.
 *
 * Dedicated ports keep this gate independent of the other Playwright runners in
 * the shared harness workspace.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const ENABLED_PORT = Number(process.env.HARNESS_REWIND_ENABLED_PORT ?? 3093);
const DISABLED_PORT = Number(process.env.HARNESS_REWIND_DISABLED_PORT ?? 3094);
const STATIC_PORT = Number(process.env.HARNESS_REWIND_STATIC_PORT ?? 4287);
const CLIENT_ROOT =
  process.env.HARNESS_CLIENT_ROOT ?? "/tmp/saa4385-client/browser";

export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4385-rewind.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4385",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${STATIC_PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `rm -rf /tmp/saa4385-home-${ENABLED_PORT} && node tests/e2e/harness-rewind-server.mjs`,
      cwd: "../..",
      url: `http://127.0.0.1:${ENABLED_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_MOCK_PORT: String(ENABLED_PORT),
        HARNESS_STATIC_PORT: String(STATIC_PORT),
        HARNESS_REWIND_ENABLED: "1",
        HARNESS_REWIND_HOME: `/tmp/saa4385-home-${ENABLED_PORT}`,
      },
    },
    {
      command: `rm -rf /tmp/saa4385-home-${DISABLED_PORT} && node tests/e2e/harness-rewind-server.mjs`,
      cwd: "../..",
      url: `http://127.0.0.1:${DISABLED_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_MOCK_PORT: String(DISABLED_PORT),
        HARNESS_STATIC_PORT: String(STATIC_PORT),
        HARNESS_REWIND_ENABLED: "0",
        HARNESS_REWIND_HOME: `/tmp/saa4385-home-${DISABLED_PORT}`,
      },
    },
    {
      command: "node tests/e2e/harness-client-static-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${STATIC_PORT}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_STATIC_PORT: String(STATIC_PORT),
        HARNESS_CLIENT_ROOT: CLIENT_ROOT,
      },
    },
  ],
});
