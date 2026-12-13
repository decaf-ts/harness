import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-3582 Phase-2 residual controls R1–R3 runner.
 *
 * `harness-fixture-server.mjs` serves the built Angular client
 * (`dist/client/browser`) as static files; the spec layers the shared
 * deterministic harness REST fixtures from `harness-api-mock.ts` under the
 * `/harness-api` path prefix, plus stateful agent/workflow/cost handlers so the
 * create → test → publish, run → resume, and usage-export journeys are real
 * user flows against the built client.
 *
 * `colorScheme: "light"` pins the OS preference for deterministic screenshots.
 */
const PORT = Number(process.env.HARNESS_R1_R3_PORT ?? 4314);

export default defineConfig({
  testDir: ".",
  testMatch: "**/phase2-r1-r3-controls.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-r1-r3",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    acceptDownloads: true,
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
