import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { TOOL_POST_EXECUTE_EVENT } from "../../../../src/backend/core/tools/pipeline";
import {
  SANDBOX_POLICY_EVENT_TYPE,
  SandboxPolicyService,
  registerSandboxPolicyEventType,
  type SandboxPolicyRecord,
  type SandboxProviderLike,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import {
  ProbeTool,
  removeDir,
  tempDir,
  toolCall,
} from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function stubProvider(): SandboxProviderLike {
  return {
    async confine(argv) {
      return {
        argv: [...argv],
        enforcement: "full",
        denialSignatures: [],
        runnerFailureRules: [],
      };
    },
  };
}

describe("integration: sandbox policy resolved from model context and recorded per call", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let sandbox: SandboxPolicyService;
  let workspaceRoot: string;
  let probe: ProbeTool;
  let disposeListener: (() => void) | undefined;
  let disposeEventTypes: (() => void) | undefined;
  let disposeTool: (() => void) | undefined;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-sandbox-int-");
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-sandbox-int-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      maxConcurrent: 1,
    });
    probe = new ProbeTool("sandbox_probe", async () => "probe-ok");
    disposeTool = registry.register(probe);
    sandbox = new SandboxPolicyService(async () => stubProvider());
    sandbox.configure({ defaultMode: "read-only", workspaceRoot });
    disposeEventTypes = registerSandboxPolicyEventType();
    disposeListener = bus.register(
      TOOL_POST_EXECUTE_EVENT,
      "serial",
      sandbox.createPolicyRecordingListener()
    );
  });

  afterEach(async () => {
    disposeListener?.();
    disposeListener = undefined;
    disposeEventTypes?.();
    disposeEventTypes = undefined;
    disposeTool?.();
    disposeTool = undefined;
    bus.clear();
    await sandbox.dispose();
    await removeDir(workspaceRoot);
  });

  async function policyEvents(sessionId: string): Promise<SandboxPolicyRecord[]> {
    const history = await sessions.history(sessionId);
    return history
      .filter((event) => event.type === SANDBOX_POLICY_EVENT_TYPE)
      .map((event) => event.payload as SandboxPolicyRecord);
  }

  it("records a sandbox/policy event for the executed tool call", async () => {
    const session = await sessions.createSession({ title: "sandbox" });
    const postPayloads: Array<{ call?: { id?: string }; sessionId?: string }> = [];
    bus.register(TOOL_POST_EXECUTE_EVENT, "serial", (payload: any) => {
      postPayloads.push(payload);
    });

    const results = await registry.execute(session.sessionId, [
      toolCall("call-sandbox", "sandbox_probe", {}),
    ]);

    expect(postPayloads).toHaveLength(1);
    expect(postPayloads[0].call?.id).toBe("call-sandbox");
    expect(results).toHaveLength(1);
    expect(results[0].isError).toBe(false);
    expect(probe.calls).toBe(1);

    const records = await policyEvents(session.sessionId);
    expect(records).toHaveLength(1);
    const [record] = records;
    expect(record.sessionId).toBe(session.sessionId);
    expect(record.mode).toBe("read-only");
    expect(record.workspaceRoot).toBe(workspaceRoot);
    expect(record.callId).toBe("call-sandbox");
    expect(record.toolName).toBe("sandbox_probe");
    expect(typeof record.recordedAt).toBe("number");
  });

  it("resolves explicit mode and workingDirectory from the model context", async () => {
    const session = await sessions.createSession({ title: "resolve" });
    const workingDirectory = await tempDir("harness-sandbox-cwd-");

    const policy = sandbox.resolve({
      sessionId: session.sessionId,
      mode: "workspace-write",
      workingDirectory,
    });

    expect(policy.mode).toBe("workspace-write");
    expect(policy.workspaceRoot).toBe(workingDirectory);
    expect(policy.sessionId).toBe(session.sessionId);

    await removeDir(workingDirectory);
  });

  it("applies the per-session override while explicit context mode wins", async () => {
    const session = await sessions.createSession({ title: "override" });

    expect(sandbox.resolve({ sessionId: session.sessionId }).mode).toBe(
      "read-only"
    );

    const previous = sandbox.setMode(session.sessionId, "danger-full-access");
    expect(previous).toBeUndefined();
    expect(sandbox.getMode(session.sessionId)).toBe("danger-full-access");
    expect(sandbox.resolve({ sessionId: session.sessionId }).mode).toBe(
      "danger-full-access"
    );

    expect(
      sandbox.resolve({ sessionId: session.sessionId, mode: "workspace-write" })
        .mode
    ).toBe("workspace-write");

    expect(sandbox.clearMode(session.sessionId)).toBe("danger-full-access");
    expect(sandbox.resolve({ sessionId: session.sessionId }).mode).toBe(
      "read-only"
    );
  });

  it("fails closed with SANDBOX_INVALID_ROOT for an invalid (relative) root", () => {
    expect(() =>
      sandbox.resolve({ workingDirectory: "relative/workspace" })
    ).toThrow(/SANDBOX_INVALID_ROOT/);
    expect(() =>
      sandbox.resolve({ workspaceRoot: "relative/workspace" })
    ).toThrow(/SANDBOX_INVALID_ROOT/);
  });

  it("resolveAndRecord persists the resolved policy for a session", async () => {
    const session = await sessions.createSession({ title: "record" });
    const workingDirectory = await tempDir("harness-sandbox-record-cwd-");

    const resolved = await sandbox.resolveAndRecord(
      {
        sessionId: session.sessionId,
        mode: "workspace-write",
        workingDirectory,
      },
      { callId: "record-1", toolName: "probe" }
    );

    expect(resolved.mode).toBe("workspace-write");
    const records = await policyEvents(session.sessionId);
    expect(records).toHaveLength(1);
    expect(records[0].mode).toBe("workspace-write");
    expect(records[0].workspaceRoot).toBe(workingDirectory);
    expect(records[0].callId).toBe("record-1");
    expect(records[0].toolName).toBe("probe");

    await removeDir(workingDirectory);
  });
});
