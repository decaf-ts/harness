import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3554 Phase-2 screens set 2 runner.
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`) as static files; the spec layers deterministic
 * harness REST fixtures under the `/harness-api` path prefix for the eval
 * plane, providers/runners catalog, cost ledger, chat decisions and the
 * workflow editor. Each screen is driven against the built client so the
 * plugin route guard runs exactly as it does in production.
 *
 * `colorScheme: "light"` pins the OS preference for deterministic screenshots.
 */
const PORT = Number(process.env.HARNESS_PHASE2_SET2_PORT ?? 4313);

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-screens-set2.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-phase2-set2",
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
