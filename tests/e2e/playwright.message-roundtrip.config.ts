import { defineConfig, devices } from "@playwright/test";

/**
 * Message round-trip proof.
 *
 * Two servers come up:
 *  - `harness-message-proof-server.mjs` boots the REAL compiled harness
 *    (`lib/esm`) with the deterministic `mock` LLM provider and RAM
 *    persistence. No harness route is mocked.
 *  - `harness-client-static-server.mjs` only serves the BUILT Angular client;
 *    the spec points it at the proof API through `HARNESS_API_BASE_URL`.
 *
 * Prerequisites: `npm run build` (server `lib/esm` + client `dist/client`).
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_PROOF_API_PORT ?? 3098);
const STATIC_PORT = Number(process.env.HARNESS_PROOF_STATIC_PORT ?? 4319);
const BASE_URL = `http://127.0.0.1:${STATIC_PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/message-roundtrip.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 60_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-message-roundtrip",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/e2e/harness-message-proof-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_PROOF_API_PORT: String(API_PORT),
        HARNESS_PROOF_STATIC_PORT: String(STATIC_PORT),
      },
    },
    {
      command: "node tests/e2e/harness-client-static-server.mjs",
      cwd: "../..",
      url: `${BASE_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_STATIC_PORT: String(STATIC_PORT),
        HARNESS_CLIENT_ROOT:
          process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser",
      },
    },
  ],
});
