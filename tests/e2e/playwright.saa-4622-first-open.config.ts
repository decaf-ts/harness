/**
 * @description Playwright configuration for the SAA-4622 clean first-open flow.
 * @summary Prepares a disposable workspace with sample files, generates a
 * self-signed TLS certificate for the local provider fixture, and boots the
 * static preview, HTTPS mock provider, and harness server for the E2E spec.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defineConfig, devices } from "@playwright/test";

const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string"
  )
);

const API_PORT = Number(process.env.HARNESS_FIRST_OPEN_API_PORT ?? 3171);
const STATIC_PORT = Number(process.env.HARNESS_FIRST_OPEN_STATIC_PORT ?? 4471);
const HTTPS_PORT = Number(process.env.HARNESS_FIRST_OPEN_HTTPS_PORT ?? 8471);
const MODEL = process.env.HARNESS_FIRST_OPEN_MODEL ?? "e2e-pdm-model";
const SYNTHETIC_KEY =
  process.env.HARNESS_FIRST_OPEN_SYNTHETIC_KEY ??
  "saa-4622-synthetic-pdm-key-not-a-real-secret";
const CLIENT_ROOT =
  process.env.HARNESS_CLIENT_ROOT ?? "dist/client/browser";
const CERT_DIR =
  process.env.HARNESS_FIRST_OPEN_CERT_DIR ??
  join(tmpdir(), "harness-saa-4622-e2e-cert");
const ROOT =
  process.env.HARNESS_FIRST_OPEN_ROOT ??
  join(tmpdir(), `saa4622-first-open-${API_PORT}`);
const WORKSPACE_ROOT =
  process.env.HARNESS_FIRST_OPEN_WORKSPACE_ROOT ??
  join(ROOT, "workspace");
const FIXTURE_LOG =
  process.env.HARNESS_FIRST_OPEN_FIXTURE_LOG ??
  join(ROOT, "fixture-requests.json");

const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAEklEQVR4nGP438DwHx9mGBkKAFPWn4ETg8N3AAAAAElFTkSuQmCC";

/**
 * @description Ensure a self-signed certificate exists for the HTTPS fixture.
 * @summary Generates an RSA certificate for `127.0.0.1` with `openssl` when the
 * cert or key file is missing.
 * @returns {string} the absolute certificate file path.
 * @function ensureCertificate
 */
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
      { stdio: "ignore" }
    );
  }
  return certFile;
}

/**
 * @description Reset the E2E root and seed the sample workspace tree.
 * @summary Removes the previous run root, creates markdown, text, code, and
 * image fixtures under the workspace folder, and clears the fixture request log.
 * @returns {void}
 * @function prepareWorkspace
 */
function prepareWorkspace(): void {
  rmSync(ROOT, { recursive: true, force: true });
  mkdirSync(ROOT, { recursive: true });
  mkdirSync(join(WORKSPACE_ROOT, "src"), { recursive: true });
  mkdirSync(join(WORKSPACE_ROOT, "docs"), { recursive: true });
  writeFileSync(
    join(WORKSPACE_ROOT, "README.md"),
    [
      "# SAA-4622 Workspace README",
      "",
      "This workspace belongs to the SAA-4622 first-open end-to-end flow.",
      "",
      "The launch phrase is **AMBER-HERON-7421**.",
      "",
    ].join("\n"),
    "utf8"
  );
  writeFileSync(
    join(WORKSPACE_ROOT, "notes.txt"),
    "SAA-4622 plain text note for the explorer preview.\n",
    "utf8"
  );
  writeFileSync(
    join(WORKSPACE_ROOT, "src", "app.ts"),
    [
      "export function greet(name: string): string {",
      "  return `Hello ${name} from SAA-4622 code file`;",
      "}",
      "",
    ].join("\n"),
    "utf8"
  );
  writeFileSync(
    join(WORKSPACE_ROOT, "docs", "guide.md"),
    "# Guide\n\nNested markdown guide for the SAA-4622 explorer.\n",
    "utf8"
  );
  writeFileSync(
    join(WORKSPACE_ROOT, "image.png"),
    Buffer.from(PNG_BASE64, "base64")
  );
  realpathSync(WORKSPACE_ROOT);
  rmSync(FIXTURE_LOG, { force: true });
}

prepareWorkspace();
const CERT_FILE = ensureCertificate();

/**
 * @description Playwright project configuration for the first-open E2E spec.
 * @summary Runs the spec serially with retries disabled and three managed
 * `webServer` processes: the built client preview, the HTTPS mock provider,
 * and the harness API server.
 */
export default defineConfig({
  testDir: ".",
  testMatch: "**/saa-4622-first-open-flow.e2e.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../workdocs/screenshots/.playwright-saa-4622",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${STATIC_PORT}`,
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    permissions: ["clipboard-read", "clipboard-write"],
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
      command: "node tests/e2e/harness-first-open-https-fixture.mjs",
      cwd: "../..",
      url: `https://127.0.0.1:${HTTPS_PORT}/health`,
      reuseExistingServer: false,
      ignoreHTTPSErrors: true,
      timeout: 30_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_FIRST_OPEN_HTTPS_PORT: String(HTTPS_PORT),
        HARNESS_FIRST_OPEN_CERT_DIR: CERT_DIR,
        HARNESS_FIRST_OPEN_WORKSPACE_ROOT: WORKSPACE_ROOT,
        HARNESS_FIRST_OPEN_MODEL: MODEL,
        HARNESS_FIRST_OPEN_SYNTHETIC_KEY: SYNTHETIC_KEY,
        HARNESS_FIRST_OPEN_FIXTURE_LOG: FIXTURE_LOG,
      },
    },
    {
      command: "node tests/e2e/harness-first-open-server.mjs",
      cwd: "../..",
      url: `http://127.0.0.1:${API_PORT}/plugins`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...inheritedEnv,
        HARNESS_FIRST_OPEN_API_PORT: String(API_PORT),
        HARNESS_FIRST_OPEN_STATIC_PORT: String(STATIC_PORT),
        HARNESS_FIRST_OPEN_ROOT: ROOT,
        HARNESS_FIRST_OPEN_WORKSPACE_ROOT: WORKSPACE_ROOT,
        NODE_EXTRA_CA_CERTS: CERT_FILE,
      },
    },
  ],
});
