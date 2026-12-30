import "reflect-metadata";
import { join } from "node:path";
import {
  ShellTool,
  type ShellToolConfig,
} from "../../../../src/backend/core/tools/builtin/shell.tool";
import type {
  SandboxConfinedArgvLike,
  SandboxExecutionPolicy,
  SandboxPolicyResolver,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { removeDir, tempDir } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

interface ConfinementCall {
  argv: string[];
  policy: SandboxExecutionPolicy;
}

function passThroughResolver(
  mode: SandboxExecutionPolicy["mode"],
  workspaceRoot: string,
  calls: ConfinementCall[]
): SandboxPolicyResolver {
  const policy: SandboxExecutionPolicy = { mode, workspaceRoot };
  const confine = async (
    argv: readonly string[],
    request: { sessionId?: string } = {}
  ): Promise<SandboxConfinedArgvLike> => {
    const resolved: SandboxExecutionPolicy = {
      ...policy,
      ...(request.sessionId === undefined
        ? {}
        : { sessionId: request.sessionId }),
    };
    calls.push({ argv: [...argv], policy: resolved });
    return {
      argv: [...argv],
      enforcement: "full",
      denialSignatures: [],
      runnerFailureRules: [],
    };
  };
  return {
    resolve: (request) => ({
      ...policy,
      ...(request?.sessionId === undefined
        ? {}
        : { sessionId: request.sessionId }),
    }),
    confine,
  };
}

describe("shell tool applies the resolved sandbox policy", () => {
  let workspaceRoot: string;
  let context: ToolExecutionContext;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-shell-sandbox-");
    context = {
      sessionId: "shell-sandbox-session",
      workspaceRoot,
      workingDirectory: join(
        workspaceRoot,
        ".harness",
        "sessions",
        "shell-sandbox-session"
      ),
    };
  });

  afterEach(async () => {
    await removeDir(workspaceRoot);
  });

  function shellConfig(
    sandbox: SandboxPolicyResolver
  ): ShellToolConfig {
    return {
      workspaceRoot,
      allowedCommands: ["node"],
      sandbox,
    };
  }

  it("danger-full-access spawns the original argv and reports the resolved mode", async () => {
    const calls: ConfinementCall[] = [];
    const resolver = passThroughResolver(
      "danger-full-access",
      workspaceRoot,
      calls
    );
    const tool = new ShellTool(shellConfig(resolver));

    const output = await tool.execute(
      { argv: ["node", "-e", "process.stdout.write('sandbox-ok')"] },
      context
    );

    expect(output.content).toContain("sandbox-ok");
    expect(output.meta?.code).toBe(0);
    expect(output.meta?.sandbox).toBe("danger-full-access");
    expect(output.meta?.sandboxEnforcement).toBe("full");
    expect(output.meta?.sandboxDenied).toBe(false);
    expect(calls).toHaveLength(1);
    expect(calls[0].policy.mode).toBe("danger-full-access");
    expect(calls[0].policy.sessionId).toBe("shell-sandbox-session");
    expect(calls[0].argv).toEqual([
      "node",
      "-e",
      "process.stdout.write('sandbox-ok')",
    ]);
  });

  it("workspace-write still passes through confine and reports the resolved mode", async () => {
    const calls: ConfinementCall[] = [];
    const resolver = passThroughResolver(
      "workspace-write",
      workspaceRoot,
      calls
    );
    const tool = new ShellTool(shellConfig(resolver));

    const output = await tool.execute(
      { argv: ["node", "-e", "process.stdout.write('confined-ok')"] },
      context
    );

    expect(output.content).toContain("confined-ok");
    expect(output.content).toContain("sandbox: workspace-write");
    expect(output.meta?.sandbox).toBe("workspace-write");
    expect(output.meta?.sandboxEnforcement).toBe("full");
    expect(calls).toHaveLength(1);
    expect(calls[0].policy.mode).toBe("workspace-write");
  });

  it("keeps pre-2.9 behavior when no sandbox resolver is configured", async () => {
    const tool = new ShellTool({
      workspaceRoot,
      allowedCommands: ["node"],
    });

    const output = await tool.execute(
      { argv: ["node", "-e", "process.stdout.write('legacy-ok')"] },
      context
    );

    expect(output.content).toContain("legacy-ok");
    expect(output.meta?.sandbox).toBeUndefined();
    expect(output.meta?.sandboxEnforcement).toBeUndefined();
  });
});
