import { defineConfig } from "@playwright/test";

/**
 * SAA-3214: the reference plugin against the REAL backend, without a browser.
 *
 * `harness-dummy-server.mjs` boots the compiled harness server (ESM build) with the creator and dummy
 * plugins allowlisted, and refuses to be ready until `/dummy/ping` answers correctly. The with-ai key is
 * consumed at server boot, never printed.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_DUMMY_API_PORT ?? 3191);

export default defineConfig({
  testDir: ".",
  testMatch: "**/dummy-plugin.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-dummy-plugin",
  webServer: [
    {
      command: "node tests/e2e/harness-dummy-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/dummy/ping`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_REAL_PORT: String(API_PORT),
      },
    },
  ],
});
