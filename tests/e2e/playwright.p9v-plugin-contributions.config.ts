import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3802 real-client UI e2e.
 *
 * Two servers come up:
 *  - `p9v-plugin-contributions-server.mjs` boots the compiled harness with all
 *    23 workspace plugins enabled — every plugin page/panel/catalog is REAL.
 *  - `harness-fixture-server.mjs` only serves the built Angular client as
 *    static files on its own port; the client is pointed at the real API via
 *    `HARNESS_API_BASE_URL`, so no API fixture is used.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_P9V_PORT ?? 3490);
const STATIC_PORT = Number(process.env.HARNESS_P9V_STATIC_PORT ?? 4490);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/p9v-plugin-contributions.real-client.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 300_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-3802",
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
      command: "node tests/e2e/p9v-plugin-contributions-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_P9V_PORT: String(API_PORT),
        HARNESS_P9V_STATIC_PORT: String(STATIC_PORT),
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
