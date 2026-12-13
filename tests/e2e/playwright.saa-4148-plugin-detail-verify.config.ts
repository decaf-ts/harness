import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4148 re-verify runner — plugin README detail-depth slice
 * (Permissions / Changelog / Versions / Logs tabs) plus the SAA-4137
 * fingerprint unit fix regression.
 *
 * Serves the frozen built Angular client (`dist/client/browser`,
 * index.html sha256 78b20513…, main.js c52ccdf6…) as static files and mocks the
 * harness REST surface per page so the run is hermetic.
 */
const PORT = Number(process.env.HARNESS_SAA4148_PORT ?? 4348);

export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4148-plugin-detail-verify.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4148",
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
      HARNESS_CLIENT_ROOT:
        process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
    },
  },
});
