import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  registerLspBundle,
  type LspModuleLike,
  type LspServerConfigLike,
} from "../../../../src/backend/core/tools/builtin/lsp.tool";
import {
  LspService,
  LspStdioProvider,
} from "@decaf-ts/integrations";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FIXTURE = join(__dirname, "fixtures", "lsp-server.cjs");

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

async function readFixturePid(pidFile: string): Promise<number | undefined> {
  try {
    const pid = Number((await readFile(pidFile, "utf8")).trim());
    return Number.isInteger(pid) ? pid : undefined;
  } catch {
    return undefined;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function waitForPidGone(pid: number, timeoutMs = 5_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) return true;
    await new Promise((resolveTick) => setTimeout(resolveTick, 25));
  }
  return !isAlive(pid);
}

async function forceKill(pid: number): Promise<void> {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
  await waitForPidGone(pid, 2_000);
}

describe("lsp tool through the real ToolRegistry pipeline", () => {
  let base: string;
  let workspaceRoot: string;
  let pidFile: string;
  let exitFile: string;
  let envFile: string;
  const savedEnv = new Map<string, string | undefined>();
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let bundle: ReturnType<typeof registerLspBundle>;
  let sessionId: string;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "harness-lsp-"));
    workspaceRoot = join(base, "workspace");
    await mkdir(workspaceRoot, { recursive: true });
    await writeFile(
      join(workspaceRoot, "subject.ts"),
      "export const subject = 42;\nexport function use() {\n  return subject;\n}\n",
      "utf8"
    );
    pidFile = join(base, "fixture.pid");
    exitFile = join(base, "fixture.exit");
    envFile = join(base, "fixture.env.json");
    for (const [name, value] of [
      ["FAKE_API_KEY", "fake-provider-key"],
      ["DATABASE_URL", "postgres://user:fake@db/app"],
      ["HARNESS__X", "fake-internal"],
    ] as const) {
      savedEnv.set(name, process.env[name]);
      process.env[name] = value;
    }

    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-lsp-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });

    const config: LspServerConfigLike = {
      transport: "stdio",
      serverName: "fixture",
      command: process.execPath,
      args: [FIXTURE],
      extensionToLanguage: { ".ts": "typescript" },
      requestTimeoutMs: 5_000,
      startupTimeoutMs: 5_000,
      shutdownTimeoutMs: 2_000,
      killGraceMs: 500,
      env: {
        LSP_FIXTURE_PID_FILE: pidFile,
        LSP_FIXTURE_EXIT_FILE: exitFile,
        LSP_FIXTURE_ENV_FILE: envFile,
        LSP_EXPLICIT_TOKEN: "lsp-config-token",
      },
    };

    const loader = async (): Promise<LspModuleLike> => ({
      LspService,
      LspStdioProvider,
    });
    bundle = registerLspBundle(registry, { configs: [config], loader });
    await bundle.ready;
    expect(bundle.lastError()).toBeUndefined();
    expect(registry.has("lsp")).toBe(true);

    const session = await sessions.createSession({ title: "lsp" });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    bundle?.dispose();
    const pid = await readFixturePid(pidFile);
    if (pid !== undefined && !(await waitForPidGone(pid, 2_000))) {
      // Keep the suite isolated even when bundle.dispose() leaks the child.
      await forceKill(pid);
    }
    if (base) await rm(base, { recursive: true, force: true });
    for (const [name, value] of savedEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    savedEnv.clear();
  });

  it("bundle.dispose terminates the spawned LSP process", async () => {
    const [result] = await registry.execute(sessionId, [
      {
        id: "lsp-dispose-spawn",
        name: "lsp",
        args: {
          operation: "goToDefinition",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);
    expect(result.isError).toBe(false);

    const pid = await readFixturePid(pidFile);
    expect(pid).toBeDefined();
    expect(isAlive(pid as number)).toBe(true);

    bundle.dispose();

    expect(await waitForPidGone(pid as number, 5_000)).toBe(true);
    expect(isAlive(pid as number)).toBe(false);
  });

  it("starts the LSP server with the filtered environment and its configured entries", async () => {
    const [result] = await registry.execute(sessionId, [
      {
        id: "lsp-env",
        name: "lsp",
        args: {
          operation: "goToDefinition",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);
    expect(result.isError).toBe(false);
    const seen = JSON.parse(await readFile(envFile, "utf8")) as Record<string, string>;
    expect(seen.FAKE_API_KEY).toBeUndefined();
    expect(seen.HARNESS__X).toBeUndefined();
    expect(seen.DATABASE_URL).toBe("postgres://user:fake@db/app");
    expect(seen.PATH).toBeTruthy();
    expect(seen.HOME).toBeTruthy();
    expect(seen.LSP_EXPLICIT_TOKEN).toBe("lsp-config-token");
  });

  it("returns rendered one-based locations for goToDefinition", async () => {
    const [result] = await registry.execute(sessionId, [
      {
        id: "lsp-definition",
        name: "lsp",
        args: {
          operation: "goToDefinition",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);

    expect(result.isError).toBe(false);
    expect(result.content).toContain("subject.ts:3:5");
    expect(result.meta).toMatchObject({
      operation: "goToDefinition",
      count: 1,
    });
  });

  it("renders hover text for a hover call", async () => {
    const [result] = await registry.execute(sessionId, [
      {
        id: "lsp-hover",
        name: "lsp",
        args: {
          operation: "hover",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);

    expect(result.isError).toBe(false);
    expect(result.content).toContain("const subject = 42");
    expect(result.meta).toMatchObject({ operation: "hover", found: true });
  });

  it("returns an error result for an invalid operation", async () => {
    const [result] = await registry.execute(sessionId, [
      {
        id: "lsp-bad-operation",
        name: "lsp",
        args: {
          operation: "navigate",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);

    expect(result.isError).toBe(true);
    expect(result.content).toContain("lsp operation must be one of");
  });

  it("returns an error result for a non-positive coordinate", async () => {
    const [result] = await registry.execute(sessionId, [
      {
        id: "lsp-bad-coordinate",
        name: "lsp",
        args: {
          operation: "goToDefinition",
          file_path: "subject.ts",
          line: 0,
          character: 1,
        },
      },
    ]);

    expect(result.isError).toBe(true);
    expect(result.content).toContain("positive integer");
  });
});
