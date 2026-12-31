/**
 * Exercises `bin/patch-env.mjs` against an isolated temp project so the repo's
 * own root env files and `src/frontend/src/environments/environment.ts`
 * are never touched.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "patch-env.mjs");
const TEMPLATE_PATH = join(REPO_ROOT, ".env.template");
const OUTPUT_RELATIVE = join(
  "src",
  "frontend",
  "src",
  "environments",
  "environment.ts",
);

interface PatchEnvOptions {
  envFile?: Record<string, string>;
  omitEnvFile?: boolean;
  mutateTemplate?: (template: string) => string;
}

function writeEnvFile(path: string, values: Record<string, string>): void {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  writeFileSync(path, `${lines.join("\n")}\n`, "utf8");
}

/**
 * Build a temp package root with the real template, the client environment
 * output dir (`bin/patch-env.mjs` writes frontend) and the requested env.
 */
function prepareProject({
  envFile = {},
  omitEnvFile = false,
  mutateTemplate,
}: PatchEnvOptions): string {
  const dir = mkdtempSync(join(tmpdir(), "patch-env-test-"));
  mkdirSync(join(dir, "src", "frontend", "src", "environments"), {
    recursive: true,
  });
  const template = readFileSync(TEMPLATE_PATH, "utf8");
  writeFileSync(
    join(dir, ".env.template"),
    mutateTemplate ? mutateTemplate(template) : template,
    "utf8",
  );
  if (!omitEnvFile) {
    writeEnvFile(join(dir, ".env.local"), envFile);
  }
  return dir;
}

/** Run the real script from the temp root and return the generated file. */
function runScript(dir: string): string {
  execFileSync(process.execPath, [SCRIPT_PATH], {
    cwd: dir,
    stdio: "pipe",
  });
  return readFileSync(join(dir, OUTPUT_RELATIVE), "utf8");
}

describe("patch-env.mjs", () => {
  it("expands the template defaults into the generated environment", () => {
    const dir = prepareProject({ envFile: {} });

    const output = runScript(dir);

    expect(output).toContain("app: 'Decaf Harness'");
    expect(output).toContain("env: 'harness'");
    expect(output).toContain("host: '127.0.0.1:3080'");
    expect(output).toContain("protocol: 'http'");
    expect(output).toContain("baseUrl: ''");
    expect(output).toContain("pluginUiDynamic: true");
    expect(output).toContain("i18nEnabled: true");
    expect(output).not.toMatch(/\$\{[A-Z0-9_]+\}/);
  });

  it("lets .env.local override the template defaults", () => {
    const dir = prepareProject({
      envFile: {
        APP_NAME: "Local name",
        HARNESS__HOST: "api.example.com",
        HARNESS__PORT: "8443",
      },
    });

    const output = runScript(dir);

    expect(output).toContain("app: 'Local name'");
    expect(output).toContain("env: 'harness'");
    expect(output).toContain("host: 'api.example.com:8443'");
  });

  it("writes an empty apiToken whatever the server auth token holds", () => {
    const dir = prepareProject({
      envFile: { HARNESS__AUTH__TOKEN: "server-token" },
    });

    const output = runScript(dir);

    expect(output).toContain("apiToken: ''");
    expect(output).not.toContain("server-token");
  });

  it("writes an empty apiToken whatever HARNESS_API_TOKEN holds", () => {
    const dir = prepareProject({
      envFile: {
        HARNESS__AUTH__TOKEN: "server-token",
        HARNESS_API_TOKEN: "client-token",
      },
    });

    const output = runScript(dir);

    expect(output).toContain("apiToken: ''");
    expect(output).not.toContain("client-token");
    expect(output).not.toContain("server-token");
  });

  it("reports an unresolved placeholder and leaves the generated file untouched", () => {
    const dir = prepareProject({
      envFile: {},
      mutateTemplate: (template) =>
        template.replace(/^APP_NAME=.*$/m, ""),
    });

    let failure: { status?: number; stderr?: string } | undefined;
    try {
      runScript(dir);
    } catch (thrown) {
      failure = thrown as { status?: number; stderr?: string };
    }

    expect(failure?.status).toBe(1);
    expect(String(failure?.stderr)).toContain("${APP_NAME}");
    expect(existsSync(join(dir, OUTPUT_RELATIVE))).toBe(false);
  });

  it("falls back to the template defaults when .env.local is missing", () => {
    const dir = prepareProject({ omitEnvFile: true });

    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
      cwd: dir,
      encoding: "utf8",
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain(".env.local");
    expect(result.stderr).toContain("template defaults");
    const output = readFileSync(join(dir, OUTPUT_RELATIVE), "utf8");
    expect(output).toContain("app: 'Decaf Harness'");
    expect(output).toContain("env: 'harness'");
    expect(output).not.toMatch(/\$\{[A-Z0-9_]+\}/);
  });
});
