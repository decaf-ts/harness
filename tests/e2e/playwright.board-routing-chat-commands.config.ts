import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3699 board-routing + chat-slash command journey (P9-S / SAA-3629).
 *
 * Two servers:
 *  - `harness-routing-commands-server.mjs` boots the REAL compiled harness with
 *    the board and dummy plugins allowlisted, then seeds an agent, a workflow,
 *    and a board task through the public REST API.
 *  - `harness-fixture-server.mjs` serves the built Angular client from
 *    `dist/client/browser` only; the client is pointed at the real API through
 *    the spec's `HARNESS_API_BASE_URL` init script.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_ROUTING_PORT ?? 3195);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4395);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/board-routing-chat-commands.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-board-routing-chat",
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
      command: "node tests/e2e/harness-routing-commands-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/board`,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_ROUTING_PORT: String(API_PORT),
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
