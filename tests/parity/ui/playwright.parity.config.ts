import { defineConfig, devices } from "@playwright/test";

/**
 * Phase-8 parity/demo screenshot runner (SAA-2188 grade).
 *
 * Runs against the same deterministic fixture host as the mandatory i18n
 * screenshot suite (`tests/e2e/harness-fixture-server.mjs`) and the built
 * Angular client in `dist/client/browser`. The per-plugin REST/catalog routes
 * are intercepted by the spec, so captures never depend on a live model or the
 * vendored upstream app.
 */
const PORT = Number(process.env.HARNESS_FIXTURE_PORT ?? 4280);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../../workdocs/parity/evidence/ui/.playwright",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    // Stabilize text rasterization so the repeat-run byte-identity gate is not
    // defeated by sub-pixel anti-aliasing drift between capture processes. The
    // `terminal` surface differed by 6/1296000 px (max channel delta 2) on a
    // grayscale text edge only; disabling LCD sub-pixel text and sub-pixel font
    // positioning keeps glyph coverage deterministic across runs.
    launchOptions: {
      args: [
        "--disable-lcd-text",
        "--disable-font-subpixel-positioning",
        "--force-color-profile=srgb",
      ],
    },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/e2e/harness-fixture-server.mjs",
    cwd: "../../..",
    url: `${BASE_URL}/health`,
    reuseExistingServer: true,
    timeout: 30_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
