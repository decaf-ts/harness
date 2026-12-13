import { defineConfig, devices } from "@playwright/test";

/**
 * P9-O / SAA-3625 workspace-assignment and scoped-binding e2e.
 *
 * Serves the built Angular client through `harness-fixture-server.mjs` and
 * drives the P9-N scoping REST contract with `page.route`, so the projects,
 * workspaces, and integrations screens render the real `harness-ui` components
 * without a live backend.
 */
const PORT = Number(process.env.HARNESS_WORKSPACE_BINDINGS_PORT ?? 4323);

export default defineConfig({
  testDir: ".",
  testMatch: "**/workspace-bindings.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-workspace-bindings",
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
