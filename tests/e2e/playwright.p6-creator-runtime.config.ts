import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3560 P6 creator-runtime runner.
 *
 * Boots the REAL compiled harness server (`harness-p6-server.mjs`) with the
 * creator, dummy, marketplace, board, and projects plugins on an isolated
 * harness home, and serves the built Angular client. The creator console drives
 * the real request → plan → build → approve → apply → rollback pipeline.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const API_PORT = Number(process.env.HARNESS_P6_CREATOR_API_PORT ?? 3194);
const STATIC_PORT = Number(process.env.HARNESS_P6_CREATOR_STATIC_PORT ?? 4317);
const HOME = `/tmp/p6-e2e-creator-home-${API_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-creator-runtime.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p6-creator-runtime",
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
      command: `rm -rf ${HOME} && node tests/e2e/harness-p6-server.mjs`,
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        P6_HARNESS_HOME: HOME,
        P6_PLUGINS: [
          "@decaf-ts/harness-creator",
          "@decaf-ts/harness-dummy",
          "@decaf-ts/harness-extensions-marketplace",
          "@decaf-ts/harness-board",
          "@decaf-ts/harness-projects",
        ].join(","),
        HARNESS_REAL_PORT: String(API_PORT),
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
