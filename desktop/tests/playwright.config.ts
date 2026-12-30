import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

/**
 * Playwright configuration for the opening window (`desktop/splash`).
 *
 * The tests serve the prepared page from `desktop/splash/dist` over a local
 * loopback server started by the spec itself, with a recording bridge in place
 * of the Tauri one. Everything Playwright writes goes to the system temporary
 * folder.
 */
export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: path.join(os.tmpdir(), "decaf-harness-splash-playwright"),
  use: {
    browserName: "chromium",
    viewport: { width: 440, height: 300 },
    deviceScaleFactor: 2,
  },
});
