import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

/**
 * SAA-4439 / SAA-4446 providers-page E2E runner (DECAF-895).
 *
 * Boots three REAL compiled harness server phases plus a static host for the
 * built Angular client and a local HTTPS `/models` fixture:
 *
 *  - `enabled`   (3131): providers plugin allowlisted, no egress host allowlist.
 *  - `allowlist` (3132): providers plugin allowlisted + the local host in
 *    `HARNESS__PROVIDERS__ALLOWED_HOSTS` and the fixture CA trusted.
 *  - `disabled`  (3133): providers plugin not allowlisted.
 *
 * `harness-fixture-server.mjs` only serves the built client; the client learns
 * its API origin from `globalThis.HARNESS_API_BASE_URL`, set per phase by the
 * spec. `harness-providers-https-fixture.mjs` answers the OpenAI-style
 * `GET /v1/models` shape for the success connection test.
 *
 * The TLS certificate is generated (once) into a private temp directory before
 * the web servers start; the allowlist phase trusts it through
 * `NODE_EXTRA_CA_CERTS`, the fixture serves it.
 *
 * Dedicated ports keep this gate independent of the other Playwright runners.
 */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ),
);

const ENABLED_PORT = Number(process.env.HARNESS_PROVIDERS_ENABLED_PORT ?? 3131);
const ALLOWLIST_PORT = Number(
  process.env.HARNESS_PROVIDERS_ALLOWLIST_PORT ?? 3132,
);
const DISABLED_PORT = Number(
  process.env.HARNESS_PROVIDERS_DISABLED_PORT ?? 3133,
);
const STATIC_PORT = Number(process.env.HARNESS_PROVIDERS_STATIC_PORT ?? 4401);
const HTTPS_PORT = Number(process.env.HARNESS_PROVIDERS_HTTPS_PORT ?? 8444);
const CLIENT_ROOT =
  process.env.HARNESS_PROVIDERS_CLIENT_ROOT ?? "/tmp/saa-4446-client/browser";
const CERT_DIR =
  process.env.HARNESS_PROVIDERS_CERT_DIR ??
  join(tmpdir(), "harness-providers-e2e-cert");

function ensureCertificate(): string {
  const certFile = join(CERT_DIR, "cert.pem");
  const keyFile = join(CERT_DIR, "key.pem");
  if (!existsSync(certFile) || !existsSync(keyFile)) {
    mkdirSync(CERT_DIR, { recursive: true });
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        keyFile,
        "-out",
        certFile,
        "-days",
        "2",
        "-subj",
        "/CN=127.0.0.1",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-addext",
        "basicConstraints=critical,CA:TRUE",
      ],
      { stdio: "ignore" },
    );
  }
  return certFile;
}

const CERT_FILE = ensureCertificate();

function phaseEnv(port: number, plugin: "on" | "off", extra = {}) {
  return {
    ...inheritedEnv,
    HARNESS_PROVIDERS_API_PORT: String(port),
    HARNESS_PROVIDERS_STATIC_PORT: String(STATIC_PORT),
    HARNESS_PROVIDERS_PLUGIN: plugin,
    ...extra,
  };
}

export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4439-providers.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4439",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${STATIC_PORT}`,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/e2e/harness-fixture-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${STATIC_PORT}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_FIXTURE_PORT: String(STATIC_PORT),
        HARNESS_CLIENT_ROOT: CLIENT_ROOT,
      },
    },
    {
      command: "node tests/e2e/harness-providers-https-fixture.mjs",
      cwd: "../..",
      url: `https://127.0.0.1:${HTTPS_PORT}/health`,
      reuseExistingServer: false,
      ignoreHTTPSErrors: true,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_PROVIDERS_HTTPS_PORT: String(HTTPS_PORT),
        HARNESS_PROVIDERS_CERT_DIR: CERT_DIR,
      },
    },
    {
      command: "node tests/e2e/harness-providers-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${ENABLED_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: phaseEnv(ENABLED_PORT, "on"),
    },
    {
      command: "node tests/e2e/harness-providers-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${ALLOWLIST_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: phaseEnv(ALLOWLIST_PORT, "on", {
        HARNESS__PROVIDERS__ALLOWED_HOSTS: "127.0.0.1",
        NODE_EXTRA_CA_CERTS: CERT_FILE,
      }),
    },
    {
      command: "node tests/e2e/harness-providers-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${DISABLED_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: phaseEnv(DISABLED_PORT, "off"),
    },
  ],
});
