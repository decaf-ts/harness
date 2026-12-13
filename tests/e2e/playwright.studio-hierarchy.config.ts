import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3696 P9-Q Studio hierarchy builder journey.
 *
 * Serves the built Angular client through `harness-fixture-server.mjs` and
 * layers a stateful harness REST fixture (agents + `/hierarchies` CRUD +
 * `/agents/runs`) over the `/harness-api` prefix, so the spec exercises the
 * real hierarchy builder, the resolved tree, the team-run deep link, and the
 * plugin-disable route guard without a live backend.
 */
const PORT = Number(process.env.HARNESS_STUDIO_HIERARCHY_PORT ?? 4324);

export default defineConfig({
  testDir: ".",
  testMatch: "**/studio-hierarchy-builder.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-studio-hierarchy",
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
