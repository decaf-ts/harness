import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3621 P9-L plugin README catalogue runner.
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`) as static files; the spec layers a deterministic
 * harness REST fixture under `/harness-api` and mocks `GET /plugins/:id/detail`
 * with a multi-surface catalogue.
 */
const PORT = Number(process.env.HARNESS_P9L_CATALOGUE_PORT ?? 4330);

export default defineConfig({
  testDir: ".",
  testMatch: "**/plugin-readme-catalogue.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p9l-catalogue",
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
