import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3560 P6 boot chapter runner.
 *
 * Boots the configured system exactly as an operator does — `npm run start`
 * (for-nest API on :3080 + `ng serve` web on :4210) — then drives first paint,
 * navigation, and the command palette against the live dev client.
 */
export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-boot.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-p6-boot",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:4210",
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run start",
    cwd: "../..",
    url: "http://127.0.0.1:4210",
    // The shared workspace may already be running `npm run start` (SAA-3554).
    // Reuse the live configured system instead of fighting for :3080/:4210.
    reuseExistingServer: true,
    timeout: 300_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
