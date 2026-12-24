import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { TOOL_POST_EXECUTE_EVENT } from "../../../../src/backend/core/tools/pipeline";
import {
  FsWriteTool,
} from "../../../../src/backend/core/tools/builtin/fs.tool";
import { ShellTool } from "../../../../src/backend/core/tools/builtin/shell.tool";
import {
  SANDBOX_POLICY_EVENT_TYPE,
  SandboxPolicyService,
  registerSandboxPolicyEventType,
  sandboxDenialMarker,
  type SandboxConfinedArgvLike,
  type SandboxExecutionPolicy,
  type SandboxPolicyRecord,
  type SandboxPolicyResolver,
  type SandboxProviderLike,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import {
  removeDir,
  tempDir,
  toolCall,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface ConfinementCall {
  argv: string[];
  policy: SandboxExecutionPolicy;
}

function passThroughProvider(calls: ConfinementCall[]): SandboxProviderLike {
  return {
    async confine(
      argv: readonly string[],
      policy: SandboxExecutionPolicy
    ): Promise<SandboxConfinedArgvLike> {
      calls.push({ argv: [...argv], policy });
      return {
        argv: [...argv],
        enforcement: "full",
        denialSignatures: [],
        runnerFailureRules: [],
      };
    },
  };
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

describe("integration: sandboxed filesystem and shell session", () => {
  let workspaceRoot: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let sandbox: SandboxPolicyService;
  let resolver: SandboxPolicyResolver;
  let providerCalls: ConfinementCall[];
  let resolvedPolicies: SandboxExecutionPolicy[];
  let sessionId: string;
  let adapterAlias: string;
  let disposers: Array<() => void>;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-sandbox-session-");
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-sandbox-session-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      maxConcurrent: 1,
    });
    providerCalls = [];
    resolvedPolicies = [];
    sandbox = new SandboxPolicyService(async () =>
      passThroughProvider(providerCalls)
    );
    sandbox.setProviderLoader(async () => passThroughProvider(providerCalls));
    sandbox.configure({ defaultMode: "read-only", workspaceRoot });

    resolver = {
      resolve(request, ...args) {
        const policy = sandbox.resolve(request, ...args);
        resolvedPolicies.push(policy);
        return policy;
      },
      confine(argv, request, options, ...args) {
        return sandbox.confine(argv, request, options, ...args);
      },
    };

    const disposers_: Array<() => void> = [];
    disposers_.push(registerSandboxPolicyEventType());
    disposers_.push(
      bus.register(
        TOOL_POST_EXECUTE_EVENT,
        "serial",
        sandbox.createPolicyRecordingListener()
      )
    );
    disposers_.push(
      registry.register(new FsWriteTool({ workspaceRoot, sandbox: resolver }))
    );
    disposers_.push(
      registry.register(
        new ShellTool({
          workspaceRoot,
          allowedCommands: ["node"],
          sandbox: resolver,
        })
      )
    );
    disposers = disposers_;

    const session = await sessions.createSession({ title: "sandboxed session" });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    while (disposers.length) {
      const dispose = disposers.pop();
      try {
        dispose?.();
      } catch {
        // Disposal is best-effort during teardown.
      }
    }
    bus.clear();
    await sandbox.dispose();
    await removeDir(workspaceRoot);
    const { Adapter } = await import("@decaf-ts/core");
    Adapter.unregister(adapterAlias);
  });

  async function policyEvents(): Promise<SandboxPolicyRecord[]> {
    const history = await sessions.history(sessionId);
    return history
      .filter((event) => event.type === SANDBOX_POLICY_EVENT_TYPE)
      .map((event) => event.payload as SandboxPolicyRecord);
  }

  it("consults the policy per call: read-only denies fs_write, workspace-write allows it, and shell reports its resolved mode/enforcement", async () => {
    const resolvesBeforeDeny = resolvedPolicies.length;
    const denied = await registry.execute(sessionId, [
      toolCall("call-fs-denied", "fs_write", {
        path: "notes/denied.txt",
        content: "nope",
      }),
    ]);

    expect(denied).toHaveLength(1);
    expect(denied[0].isError).toBe(true);
    expect(denied[0].error?.name).toBe("SANDBOX_DENIED");
    expect(String(denied[0].error?.code)).toBe("403");
    expect(denied[0].content).toContain(sandboxDenialMarker("read-only"));
    expect(await exists(join(workspaceRoot, "notes/denied.txt"))).toBe(false);
    expect(resolvedPolicies.length).toBeGreaterThan(resolvesBeforeDeny);
    expect(resolvedPolicies.at(-1)?.sessionId).toBe(sessionId);
    expect(resolvedPolicies.at(-1)?.mode).toBe("read-only");

    let records = await policyEvents();
    expect(records).toHaveLength(1);
    expect(records[0].mode).toBe("read-only");
    expect(records[0].sessionId).toBe(sessionId);

    sandbox.setMode(sessionId, "workspace-write");
    const resolvesBeforeAllow = resolvedPolicies.length;
    const allowed = await registry.execute(sessionId, [
      toolCall("call-fs-allowed", "fs_write", {
        path: "notes/allowed.txt",
        content: "workspace-content",
      }),
    ]);

    expect(allowed).toHaveLength(1);
    expect(allowed[0].isError).toBe(false);
    expect(
      await readFile(join(workspaceRoot, "notes/allowed.txt"), "utf8")
    ).toBe("workspace-content");
    expect(resolvedPolicies.length).toBeGreaterThan(resolvesBeforeAllow);
    expect(resolvedPolicies.at(-1)?.mode).toBe("workspace-write");

    records = await policyEvents();
    expect(records).toHaveLength(2);
    expect(records[1].mode).toBe("workspace-write");

    const providerBeforeShell = providerCalls.length;
    const shell = await registry.execute(sessionId, [
      toolCall("call-shell", "shell", {
        argv: ["node", "-e", "process.stdout.write('shell-ok')"],
      }),
    ]);

    expect(shell).toHaveLength(1);
    expect(shell[0].isError).toBe(false);
    expect(shell[0].content).toContain("shell-ok");
    expect(shell[0].content).toContain("sandbox: workspace-write");
    expect(shell[0].meta?.sandbox).toBe("workspace-write");
    expect(shell[0].meta?.sandboxEnforcement).toBe("full");
    expect(shell[0].meta?.sandboxDenied).toBe(false);
    expect(providerCalls.length).toBe(providerBeforeShell + 1);
    const confinedShell = providerCalls.at(-1)!;
    expect(confinedShell.policy.mode).toBe("workspace-write");
    expect(confinedShell.policy.sessionId).toBe(sessionId);
    expect(confinedShell.argv).toEqual([
      "node",
      "-e",
      "process.stdout.write('shell-ok')",
    ]);

    records = await policyEvents();
    expect(records).toHaveLength(3);
    expect(records[2].mode).toBe("workspace-write");

    sandbox.setMode(sessionId, "danger-full-access");
    const providerBeforeFull = providerCalls.length;
    const full = await registry.execute(sessionId, [
      toolCall("call-shell-full", "shell", {
        argv: ["node", "-e", "process.stdout.write('full-ok')"],
      }),
    ]);

    expect(full[0].isError).toBe(false);
    expect(full[0].content).toContain("full-ok");
    expect(full[0].meta?.sandbox).toBe("danger-full-access");
    expect(full[0].meta?.sandboxEnforcement).toBe("full");
    expect(providerCalls.length).toBe(providerBeforeFull + 1);
    const unconfinedShell = providerCalls.at(-1)!;
    expect(unconfinedShell.policy.mode).toBe("danger-full-access");
    expect(unconfinedShell.argv).toEqual([
      "node",
      "-e",
      "process.stdout.write('full-ok')",
    ]);

    records = await policyEvents();
    expect(records).toHaveLength(4);
    expect(records[3].mode).toBe("danger-full-access");
  });

  it("echoes a provider-reported denial into the shell result and appends the denial marker", async () => {
    const echoProvider: SandboxProviderLike = {
      async confine(argv, policy) {
        if (policy.mode === "danger-full-access") {
          return {
            argv: [...argv],
            enforcement: "full",
            denialSignatures: [],
            runnerFailureRules: [],
          };
        }
        return {
          argv: [
            "node",
            "-e",
            "process.stderr.write('sandbox: permission denied');process.exit(1)",
          ],
          enforcement: "full",
          denialSignatures: ["permission denied"],
          runnerFailureRules: [],
        };
      },
    };
    sandbox.setProviderLoader(async () => echoProvider);
    sandbox.setMode(sessionId, "workspace-write");

    const result = await registry.execute(sessionId, [
      toolCall("call-shell-denied", "shell", {
        argv: ["node", "-e", "process.stdout.write('should-not-run')"],
      }),
    ]);

    expect(result[0].isError).toBe(false);
    expect(result[0].meta?.code).toBe(1);
    expect(result[0].meta?.sandbox).toBe("workspace-write");
    expect(result[0].meta?.sandboxEnforcement).toBe("full");
    expect(result[0].meta?.sandboxDenied).toBe(true);
    expect(result[0].content).toContain("permission denied");
    expect(result[0].content).toContain(
      sandboxDenialMarker("workspace-write")
    );
    expect(result[0].content).not.toContain("stdout:");
  });
});
