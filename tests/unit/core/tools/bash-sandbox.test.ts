import "reflect-metadata";
import { join } from "node:path";
import { PersistentBashTool } from "../../../../src/backend/core/tools/builtin/bash.tool";
import { HarnessPtyService } from "../../../../src/backend/core/tools/builtin/pty.service";
import type {
  PtyReadViewLike,
  PtyRuntimeLike,
  PtyScreenViewLike,
  PtySessionViewLike,
  PtySpawnRequestLike,
} from "../../../../src/backend/core/tools/builtin/pty.service";
import type {
  SandboxConfinedArgvLike,
  SandboxExecutionPolicy,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { ShellService } from "../../../../src/backend/core/tools/shell.service";
import { removeDir, tempDir } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

interface ConfinementCall {
  argv: string[];
  policy: SandboxExecutionPolicy;
}

interface SpawnCall {
  owner: string;
  request: PtySpawnRequestLike;
}

function fakeRuntime(
  spawnCalls: SpawnCall[],
  sessions: PtySessionViewLike[]
): PtyRuntimeLike {
  return {
    async spawn(owner, request) {
      spawnCalls.push({ owner, request });
      const view: PtySessionViewLike = {
        sessionId: `bash-${spawnCalls.length}`,
        type: request.type ?? "shell",
        status: { kind: "running" },
      };
      sessions.push(view);
      return view;
    },
    write: async () => undefined,
    read: (): PtyReadViewLike => ({
      text: "",
      totalLines: 0,
      lineBegin: 0,
      lineEnd: 0,
      truncated: false,
    }),
    screen: (): PtyScreenViewLike => ({
      lines: [],
      screen: "",
      totalLines: 0,
      sequence: 0,
      status: { kind: "running" },
    }),
    signal: async () => ({ delivered: true }),
    kill: async () => true,
    resize: () => undefined,
    list: () =>
      sessions.map((session) => ({
        ...session,
        status: { kind: "exited" as const, exitCode: 0, signal: null },
      })),
  };
}

function harnessPtyWithRuntime(runtime: PtyRuntimeLike): HarnessPtyService {
  const service = new HarnessPtyService();
  const seam = service as unknown as {
    loader: () => Promise<PtyRuntimeLike>;
    runtimePromise: unknown;
  };
  seam.loader = async () => runtime;
  seam.runtimePromise = undefined;
  return service;
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject, but it resolved");
    },
    (error: unknown) => error
  );
}

function confiningResolver(
  mode: SandboxExecutionPolicy["mode"],
  workspaceRoot: string,
  calls: ConfinementCall[],
  wrap: (argv: readonly string[]) => string[] = (argv) => [
    "sandbox-exec",
    ...argv,
  ]
): SandboxPolicyResolver {
  return {
    resolve: (request = {}) => ({
      mode,
      workspaceRoot: request.workingDirectory ?? workspaceRoot,
      ...(request.sessionId === undefined
        ? {}
        : { sessionId: request.sessionId }),
    }),
    confine: async (argv, request = {}): Promise<SandboxConfinedArgvLike> => {
      const policy: SandboxExecutionPolicy = {
        mode,
        workspaceRoot: request.workingDirectory ?? workspaceRoot,
        ...(request.sessionId === undefined
          ? {}
          : { sessionId: request.sessionId }),
      };
      calls.push({ argv: [...argv], policy });
      return {
        argv: wrap(argv),
        enforcement: "full",
        denialSignatures: [],
        runnerFailureRules: [],
      };
    },
  };
}

describe("bash_persistent applies the resolved sandbox policy before spawn", () => {
  let workspaceRoot: string;
  let context: ToolExecutionContext;
  let spawnCalls: SpawnCall[];
  let sessions: PtySessionViewLike[];
  let pty: HarnessPtyService;
  let shell: ShellService;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-bash-sandbox-");
    spawnCalls = [];
    sessions = [];
    pty = harnessPtyWithRuntime(fakeRuntime(spawnCalls, sessions));
    shell = new ShellService();
    context = {
      sessionId: "bash-sandbox-session",
      workspaceRoot,
      workingDirectory: join(
        workspaceRoot,
        ".harness",
        "sessions",
        "bash-sandbox-session"
      ),
    };
  });

  afterEach(async () => {
    await pty.dispose();
    await removeDir(workspaceRoot);
  });

  function tool(sandbox?: SandboxPolicyResolver): PersistentBashTool {
    return new PersistentBashTool(
      pty,
      sandbox === undefined
        ? { workspaceRoot, pollIntervalMs: 1 }
        : { workspaceRoot, pollIntervalMs: 1, sandbox },
      shell
    );
  }

  it("reset confines the interactive shell and spawns the confined argv", async () => {
    const calls: ConfinementCall[] = [];
    const sandbox = confiningResolver("workspace-write", workspaceRoot, calls);
    const expected = shell.discover({}).interactiveArgv;

    await tool(sandbox).execute({ action: "reset" }, context);

    expect(calls).toHaveLength(1);
    expect(calls[0].argv).toEqual(expected);
    expect(calls[0].policy.mode).toBe("workspace-write");
    expect(calls[0].policy.workspaceRoot).toBe(workspaceRoot);
    expect(calls[0].policy.sessionId).toBe("bash-sandbox-session");

    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].owner).toBe("bash-sandbox-session");
    expect(spawnCalls[0].request.argv).toEqual(["sandbox-exec", ...expected]);
  });

  it("run confines the shell before writing the command", async () => {
    const calls: ConfinementCall[] = [];
    const sandbox = confiningResolver("read-only", workspaceRoot, calls);
    const expected = shell.discover({}).interactiveArgv;

    await tool(sandbox).execute(
      { action: "run", command: "echo sandboxed" },
      context
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].argv).toEqual(expected);
    expect(calls[0].policy.mode).toBe("read-only");
    expect(calls[0].policy.sessionId).toBe("bash-sandbox-session");

    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].request.argv).toEqual(["sandbox-exec", ...expected]);
  });

  it("refuses to start an unconfined shell when the resolver cannot confine", async () => {
    const sandbox: SandboxPolicyResolver = {
      resolve: () => ({ mode: "workspace-write", workspaceRoot }),
    };

    const error = await rejection(
      tool(sandbox).execute({ action: "reset" }, context)
    );
    expect((error as { code?: number }).code).toBe(503);
    expect((error as Error).message).toContain("SANDBOX_UNAVAILABLE");
    expect(spawnCalls).toHaveLength(0);
  });

  it("keeps legacy interactive argv when no sandbox is configured", async () => {
    const expected = shell.discover({}).interactiveArgv;

    await tool().execute({ action: "reset" }, context);

    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].request.argv).toEqual(expected);
  });
});
