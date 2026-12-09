import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3214: dummy-plugin acceptance against the REAL backend and the REAL built
 * Angular client.
 *
 * Two servers come up:
 *  - `harness-dummy-server.mjs` boots the compiled harness server (ESM build)
 *    with the creator and dummy plugins allowlisted. `/dummy/ping` and
 *    `/plugins/ui-contributions` are REAL, and the boot script refuses to be
 *    ready until both answer correctly.
 *  - `harness-fixture-server.mjs` only serves the built Angular client as static
 *    files; the client is pointed at the real API origin through
 *    `HARNESS_API_BASE_URL` in the spec's `addInitScript`.
 *
 * No secret is typed into the UI: the with-ai key is consumed at server boot by
 * `harness-dummy-server.mjs`, never printed and never rendered.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_DUMMY_API_PORT ?? 3191);
const STATIC_PORT = Number(process.env.HARNESS_DUMMY_STATIC_PORT ?? 4314);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/dummy-plugin.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-dummy-plugin",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/e2e/harness-dummy-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/dummy/ping`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_REAL_PORT: String(API_PORT),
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
