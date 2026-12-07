import { defineConfig, devices } from "@playwright/test";

/**
 * Real-backend creator unlock e2e.
 *
 * Two servers come up:
 *  - `harness-real-server.mjs` boots the compiled harness server (ESM build)
 *    with the creator plugin allowlisted and the with-ai key supplied through
 *    the documented env order. `/creator/*` and `/skills` are REAL.
 *  - `harness-fixture-server.mjs` only serves the built Angular client as
 *    static files; it does not answer any creator/skills request because the
 *    client is pointed at the real API origin.
 *
 * The spec types the real with-ai key into the UI, so traces/screenshots are
 * disabled to avoid persisting the secret in a test artifact.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_REAL_PORT ?? 3090);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4312);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/creator-unlock.real-backend.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-real-backend",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    screenshot: "off",
    trace: "off",
  },
  webServer: [
    {
      command: "node tests/e2e/harness-real-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/creator/status`,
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
