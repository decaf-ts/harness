import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3560 P6 user-task flow runner.
 *
 * Drives the built Angular client through the shared static fixture host and a
 * stateful harness REST fixture for the Phase-2 user tasks that set 1 / set 2
 * did not cover end to end (board create/drawer/status, project switch,
 * workspace file open, chat decision answer, light/dark persistence, with-ai
 * skills).
 */
const PORT = Number(process.env.HARNESS_P6_USER_TASKS_PORT ?? 4324);

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-p6-user-tasks.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p6-user-tasks",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/e2e/harness-fixture-server.mjs",
    cwd: "../..",
    url: `http://127.0.0.1:${PORT}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      HARNESS_FIXTURE_PORT: String(PORT),
      HARNESS_CLIENT_ROOT: process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
    },
  },
});
