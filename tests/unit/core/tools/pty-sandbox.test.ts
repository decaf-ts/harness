import "reflect-metadata";
import { join } from "node:path";
import { HarnessPtyService } from "../../../../src/backend/core/tools/builtin/pty.service";
import type {
  PtyReadViewLike,
  PtyRuntimeLike,
  PtyScreenViewLike,
  PtySessionViewLike,
  PtySpawnRequestLike,
} from "../../../../src/backend/core/tools/builtin/pty.service";
import { PtyTool } from "../../../../src/backend/core/tools/builtin/pty.tool";
import { configureCommandEnvironmentFilter } from "../../../../src/backend/core/tools/childEnvironment";
import type {
  SandboxConfinedArgvLike,
  SandboxExecutionPolicy,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { removeDir, tempDir } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const POSIX = process.platform !== "win32";
const describePosix = POSIX ? describe : describe.skip;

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
        sessionId: `pty-${spawnCalls.length}`,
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
    list: () => sessions,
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

describe("pty tool applies the resolved sandbox policy before spawn", () => {
  let workspaceRoot: string;
  let context: ToolExecutionContext;
  let spawnCalls: SpawnCall[];
  let sessions: PtySessionViewLike[];
  let pty: HarnessPtyService;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-pty-sandbox-");
    spawnCalls = [];
    sessions = [];
    pty = harnessPtyWithRuntime(fakeRuntime(spawnCalls, sessions));
    context = {
      sessionId: "pty-sandbox-session",
      workspaceRoot,
      workingDirectory: join(
        workspaceRoot,
        ".harness",
        "sessions",
        "pty-sandbox-session"
      ),
    };
  });

  afterEach(async () => {
    configureCommandEnvironmentFilter(undefined);
    await pty.dispose();
    await removeDir(workspaceRoot);
  });

  it("confines an explicit open argv and spawns the confined argv", async () => {
    const calls: ConfinementCall[] = [];
    const sandbox = confiningResolver("workspace-write", workspaceRoot, calls);
    const tool = new PtyTool(pty, { workspaceRoot, sandbox });

    const output = await tool.execute(
      { action: "open", argv: ["/bin/sh", "-i"] },
      context
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].argv).toEqual(["/bin/sh", "-i"]);
    expect(calls[0].policy.mode).toBe("workspace-write");
    expect(calls[0].policy.workspaceRoot).toBe(workspaceRoot);
    expect(calls[0].policy.sessionId).toBe("pty-sandbox-session");

    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].owner).toBe("pty-sandbox-session");
    expect(spawnCalls[0].request.argv).toEqual([
      "sandbox-exec",
      "/bin/sh",
      "-i",
    ]);
    expect(output.meta?.sandbox).toBe("workspace-write");
  });

  describePosix("default interactive shell", () => {
    it("confines the platform default argv when open omits argv", async () => {
      const calls: ConfinementCall[] = [];
      const sandbox = confiningResolver(
        "workspace-write",
        workspaceRoot,
        calls
      );
      const tool = new PtyTool(pty, { workspaceRoot, sandbox });

      await tool.execute({ action: "open" }, context);

      expect(calls).toHaveLength(1);
      expect(calls[0].argv).toEqual([
        "/bin/bash",
        "--noprofile",
        "--norc",
        "-i",
      ]);
      expect(spawnCalls[0].request.argv).toEqual([
        "sandbox-exec",
        "/bin/bash",
        "--noprofile",
        "--norc",
        "-i",
      ]);
    });
  });

  it("closes the session when the command environment filter changes before a write", async () => {
    const tool = new PtyTool(pty, { workspaceRoot });
    const opened = await tool.execute(
      { action: "open", argv: ["/bin/sh", "-i"] },
      context
    );
    const sessionId = String(opened.meta?.sessionId ?? "");
    configureCommandEnvironmentFilter(["PATH"]);
    const error = await rejection(
      tool.execute({ action: "write", session_id: sessionId, data: "echo hi" }, context)
    );
    expect((error as Error).message).toContain("filter changed");
  });

  it("refuses to open an unconfined session when the resolver cannot confine", async () => {
    const sandbox: SandboxPolicyResolver = {
      resolve: () => ({ mode: "workspace-write", workspaceRoot }),
    };
    const tool = new PtyTool(pty, { workspaceRoot, sandbox });

    const error = await rejection(
      tool.execute({ action: "open", argv: ["/bin/sh", "-i"] }, context)
    );
    expect((error as { code?: number }).code).toBe(503);
    expect((error as Error).message).toContain("SANDBOX_UNAVAILABLE");
    expect(spawnCalls).toHaveLength(0);
  });

  it("keeps legacy argv behavior when no sandbox is configured", async () => {
    const tool = new PtyTool(pty, { workspaceRoot });

    await tool.execute({ action: "open", argv: ["/bin/sh", "-i"] }, context);

    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].request.argv).toEqual(["/bin/sh", "-i"]);
  });

  describePosix("legacy default argv", () => {
    it("omits argv so the runtime keeps its platform default", async () => {
      const tool = new PtyTool(pty, { workspaceRoot });

      await tool.execute({ action: "open" }, context);

      expect(spawnCalls).toHaveLength(1);
      expect(spawnCalls[0].request.argv).toBeUndefined();
    });
  });
});
