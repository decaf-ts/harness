import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3803 P9-V residual UI live e2e runner.
 *
 * Boots the REAL compiled harness server (`harness-p9v-server.mjs`) from
 * `lib/esm` with all 23 first-party plugins enabled and the LIVE DeepSeek
 * provider (from `harness/.provider` + `harness/.apiKey`, never logged), then
 * serves the BUILT Angular client through a static-only host
 * (`harness-client-static-server.mjs`). The spec points the client at the real
 * API via `HARNESS_API_BASE_URL`, so no fixture host answers any harness route.
 *
 * A dedicated port pair keeps this runner independent of the fixture-based
 * Phase-2 suites in the shared harness workspace.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const API_PORT = Number(process.env.HARNESS_P9V_API_PORT ?? 3195);
const STATIC_PORT = Number(process.env.HARNESS_P9V_STATIC_PORT ?? 4318);
const HOME = `/tmp/p9v-e2e-home-${API_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/p9v-ui-live*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p9v-ui-live",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${STATIC_PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `rm -rf ${HOME} && node tests/e2e/harness-p9v-server.mjs`,
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        P9V_HARNESS_HOME: HOME,
        HARNESS_REAL_PORT: String(API_PORT),
        HARNESS_STATIC_PORT: String(STATIC_PORT),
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
        HARNESS_CLIENT_ROOT:
          process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
      },
    },
  ],
});
