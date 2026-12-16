/**
 * Exercises `bin/patch-env.mjs` against an isolated temp project so the repo's
 * own root env files and `frontend/src/environments/environment.ts` are never
 * touched.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const REPO_ROOT = resolve(__dirname, "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "patch-env.mjs");
const TEMPLATE_PATH = join(REPO_ROOT, ".env.template");
const OUTPUT_RELATIVE = join(
  "frontend",
  "src",
  "environments",
  "environment.ts",
);

/** Read the template's own defaults so the spec follows the template keys. */
function templateDefaults(): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of readFileSync(TEMPLATE_PATH, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

interface PatchEnvOptions {
  envFile?: Record<string, string>;
  contextName?: string;
  contextFile?: Record<string, string>;
  omitContextFile?: boolean;
  mutateTemplate?: (template: string) => string;
}

function writeEnvFile(path: string, values: Record<string, string>): void {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  writeFileSync(path, `${lines.join("\n")}\n`, "utf8");
}

/** Build a temp package root with the real template and the requested envs. */
function prepareProject({
  envFile = {},
  contextName,
  contextFile = {},
  omitContextFile = false,
  mutateTemplate,
}: PatchEnvOptions): string {
  const dir = mkdtempSync(join(tmpdir(), "patch-env-test-"));
  mkdirSync(join(dir, "frontend", "src", "environments"), {
    recursive: true,
  });
  const template = readFileSync(TEMPLATE_PATH, "utf8");
  writeFileSync(
    join(dir, ".env.template"),
    mutateTemplate ? mutateTemplate(template) : template,
    "utf8",
  );
  writeEnvFile(join(dir, ".env"), envFile);
  if (!omitContextFile) {
    writeEnvFile(join(dir, `.env.${contextName ?? "local"}`), contextFile);
  }
  return dir;
}

/** Run the real script from the temp root and return the generated file. */
function runScript(dir: string, contextName?: string): string {
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.ENV_CONTEXT;
  if (contextName) childEnv.ENV_CONTEXT = contextName;
  execFileSync(process.execPath, [SCRIPT_PATH], {
    cwd: dir,
    env: childEnv,
    stdio: "pipe",
  });
  return readFileSync(join(dir, OUTPUT_RELATIVE), "utf8");
}

describe("patch-env.mjs", () => {
  it("expands the template defaults into the generated environment", () => {
    const dir = prepareProject({ envFile: {}, contextFile: {} });

    const output = runScript(dir);

    expect(output).toContain("app: 'Decaf Harness'");
    expect(output).toContain("env: 'local'");
    expect(output).toContain("host: '127.0.0.1:3080'");
    expect(output).toContain("protocol: 'http'");
    expect(output).toContain("baseUrl: ''");
    expect(output).toContain("pluginUiDynamic: true");
    expect(output).toContain("i18nEnabled: true");
    expect(output).not.toMatch(/\$\{[A-Z0-9_]+\}/);
  });

  it("lets the context file override .env and the template defaults", () => {
    const dir = prepareProject({
      envFile: { APP_NAME: "Base name" },
      contextName: "prod",
      contextFile: {
        APP_NAME: "Production name",
        HARNESS__HOST: "api.example.com",
        HARNESS__PORT: "8443",
      },
    });

    const output = runScript(dir, "prod");

    expect(output).toContain("app: 'Production name'");
    expect(output).toContain("env: 'prod'");
    expect(output).toContain("host: 'api.example.com:8443'");
  });

  it("defaults to the local context when ENV_CONTEXT is unset", () => {
    const dir = prepareProject({ envFile: {}, contextFile: {} });

    const output = runScript(dir);

    expect(output).toContain("env: 'local'");
  });

  it("mirrors the server auth token when HARNESS_API_TOKEN is empty", () => {
    const dir = prepareProject({
      envFile: {},
      contextFile: { HARNESS__AUTH__TOKEN: "server-token" },
    });

    const output = runScript(dir);

    expect(output).toContain("apiToken: 'server-token'");
  });

  it("keeps an explicit HARNESS_API_TOKEN over the server auth token", () => {
    const dir = prepareProject({
      envFile: {},
      contextFile: {
        HARNESS__AUTH__TOKEN: "server-token",
        HARNESS_API_TOKEN: "client-token",
      },
    });

    const output = runScript(dir);

    expect(output).toContain("apiToken: 'client-token'");
  });

  it("reports an unresolved placeholder and leaves the generated file untouched", () => {
    const dir = prepareProject({
      envFile: {},
      contextFile: {},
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

  it("falls back to the template defaults when the context file is missing", () => {
    const dir = prepareProject({ envFile: {}, omitContextFile: true });
    const childEnv: NodeJS.ProcessEnv = { ...process.env };
    delete childEnv.ENV_CONTEXT;

    const result = spawnSync(process.execPath, [SCRIPT_PATH], {
      cwd: dir,
      env: childEnv,
      encoding: "utf8",
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toContain(".env.local");
    expect(result.stderr).toContain("template defaults");
    const output = readFileSync(join(dir, OUTPUT_RELATIVE), "utf8");
    expect(output).toContain("app: 'Decaf Harness'");
    expect(output).toContain("env: 'local'");
    expect(output).not.toMatch(/\$\{[A-Z0-9_]+\}/);
  });
});
