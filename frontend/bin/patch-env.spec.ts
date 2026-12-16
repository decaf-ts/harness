/**
 * Exercises `frontend/bin/patch-env.mjs` against an isolated temp project so
 * the repo's own envs/ and src/environments/ files are never touched.
 */
import { execFileSync } from "node:child_process";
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

const REPO_ROOT = resolve(__dirname, "../..");
const SCRIPT_PATH = join(REPO_ROOT, "frontend", "bin", "patch-env.mjs");
const TEMPLATE_PATH = join(REPO_ROOT, "frontend", "envs", "env.template");
const OUTPUT_RELATIVE = join(
  "frontend",
  "src",
  "environments",
  "environment.ts",
);

/** Shared `envs/.env` defaults; `ENV` comes from the context file. */
const BASE_ENV = {
  APP_NAME: "Decaf Harness",
  API_HOST: "127.0.0.1:3080",
  API_PROTOCOL: "http",
  API_BASE_URL: "",
};

interface PatchEnvOptions {
  envFile?: Record<string, string>;
  contextName?: string;
  contextFile?: Record<string, string>;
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
}: PatchEnvOptions): string {
  const dir = mkdtempSync(join(tmpdir(), "patch-env-test-"));
  mkdirSync(join(dir, "frontend", "envs"), { recursive: true });
  mkdirSync(join(dir, "frontend", "src", "environments"), {
    recursive: true,
  });
  copyFileSync(TEMPLATE_PATH, join(dir, "frontend", "envs", "env.template"));
  writeEnvFile(join(dir, "frontend", "envs", ".env"), envFile);
  writeEnvFile(
    join(dir, "frontend", "envs", `.env.${contextName ?? "local"}`),
    contextFile,
  );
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
  it("expands the template from the generated env files", () => {
    const dir = prepareProject({
      envFile: BASE_ENV,
      contextFile: { ENV: "local" },
    });

    const output = runScript(dir);

    expect(output).toContain("app: 'Decaf Harness'");
    expect(output).toContain("env: 'local'");
    expect(output).toContain("host: '127.0.0.1:3080'");
    expect(output).toContain("protocol: 'http'");
    expect(output).toContain("baseUrl: ''");
    expect(output).not.toMatch(/\$\{[A-Z0-9_]+\}/);
  });

  it("lets the context file override envs/.env", () => {
    const dir = prepareProject({
      envFile: { ...BASE_ENV, ENV: "development" },
      contextName: "prod",
      contextFile: { ENV: "production", API_HOST: "api.example.com" },
    });

    const output = runScript(dir, "prod");

    expect(output).toContain("env: 'production'");
    expect(output).toContain("host: 'api.example.com'");
    expect(output).toContain("app: 'Decaf Harness'");
  });

  it("defaults to the local context when ENV_CONTEXT is unset", () => {
    const dir = prepareProject({
      envFile: BASE_ENV,
      contextFile: { ENV: "local" },
    });

    const output = runScript(dir);

    expect(output).toContain("env: 'local'");
  });

  it("reports an unresolved placeholder and leaves the generated file untouched", () => {
    const { APP_NAME: _unused, ...withoutAppName } = BASE_ENV;
    const dir = prepareProject({
      envFile: withoutAppName,
      contextFile: { ENV: "local" },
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
});
