import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { Tool } from "../../../../src/backend/core/tools/Tool";
import {
  APPROVAL_REQUESTED_CHANNEL,
  APPROVAL_RESOLVED_CHANNEL,
  ApprovalBrokerService,
} from "../../../../src/backend/core/tools/ApprovalBrokerService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import {
  createGuardListener,
  TOOL_PRE_EXECUTE_EVENT,
  type ToolPipelineContext,
} from "../../../../src/backend/core/tools/pipeline";
import { HarnessPluginsTool } from "../../../../src/backend/plugins/tools/harness-plugins.tool";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

class ProbeApprovalTool extends Tool {
  readonly name = "probe_approval_tool";
  readonly description = "requires approval";
  readonly parameters = { type: "object", properties: {} };
  override readonly requiresApproval = true;
  calls = 0;
  async execute() {
    this.calls += 1;
    return { content: "approved-body" };
  }
}

describe("approval broker and tool guard", () => {
  const workspaceRoot = process.cwd();
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let sessionId: string;
  const disposers: Array<() => void> = [];

  const register = (tool: Tool): void => {
    disposers.push(registry.register(tool));
  };

  afterEach(() => {
    while (disposers.length) disposers.pop()!();
  });

  beforeEach(async () => {
    bus = new EventBus();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `approval-broker-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    (registry as any).bus = bus;
    (registry as any).sessions = sessions;
    registry.configure({
      guardMode: "ask",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const session = await sessions.createSession({ title: "approval" });
    sessionId = session.sessionId;
  });

  it("denies approval-requiring tools with APPROVAL_UNAVAILABLE and guidance when no handler exists", async () => {
    const tool = new ProbeApprovalTool();
    register(tool);
    const [result] = await registry.execute(sessionId, [
      { id: "call-no-handler", name: tool.name, args: {} },
    ]);
    expect(result.isError).toBe(true);
    expect(result.error?.code).toBe("APPROVAL_UNAVAILABLE");
    expect(result.content).toContain("approval-capable surface");
    expect(tool.calls).toBe(0);

    const loader = {
      status: async () => [],
      install: async () => {
        throw new Error("not used");
      },
      remove: async () => {
        throw new Error("not used");
      },
    };
    register(new HarnessPluginsTool(loader as any));
    const [mutate] = await registry.execute(sessionId, [
      { id: "call-plugin-enable", name: "harness_plugins", args: { action: "enable", target: "demo" } },
    ]);
    expect(mutate.isError).toBe(true);
    expect(mutate.error?.code).toBe("APPROVAL_UNAVAILABLE");
  });

  it("allows and denies through the broker and restores the previous handler on dispose", async () => {
    const broker = new ApprovalBrokerService();
    (broker as any).bus = bus;
    const tool = new ProbeApprovalTool();
    register(tool);
    const previous = registry.settings().approvalHandler;
    const dispose = broker.install(registry as any);
    expect(typeof registry.settings().approvalHandler).toBe("function");
    expect(registry.approvalChannel()).toBe("interactive");

    const requested: unknown[] = [];
    const resolved: unknown[] = [];
    const sub1 = bus
      .observable(APPROVAL_REQUESTED_CHANNEL)
      .subscribe((payload) => requested.push(payload));
    const sub2 = bus
      .observable(APPROVAL_RESOLVED_CHANNEL)
      .subscribe((payload) => resolved.push(payload));

    const execution = registry.execute(sessionId, [
      { id: "call-allow", name: tool.name, args: { value: 1 } },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const pending = broker.pending();
    expect(pending).toHaveLength(1);
    expect(pending[0].tool).toBe(tool.name);
    expect(requested.length).toBeGreaterThan(0);

    const invalid = await broker
      .respond(pending[0].id, { id: pending[0].id, approved: "yes" as any, actor: "human", at: 1 })
      .catch((reason) => reason);
    expect(invalid.code).toBe(400);
    expect(broker.pending()).toHaveLength(1);

    const decision = await broker.respond(pending[0].id, {
      id: pending[0].id,
      approved: true,
      actor: "human",
      at: Date.now(),
    });
    expect(decision.approved).toBe(true);
    const [allowed] = await execution;
    expect(allowed.isError).toBe(false);
    expect(allowed.content).toBe("approved-body");
    expect(tool.calls).toBe(1);
    expect(broker.pending()).toHaveLength(0);
    expect(resolved.length).toBeGreaterThan(0);
    const snapshot = broker.get(pending[0].id);
    expect(snapshot?.status).toBe("approved");

    const deniedExecution = registry.execute(sessionId, [
      { id: "call-deny", name: tool.name, args: {} },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = broker.pending();
    expect(second).toHaveLength(1);
    await broker.respond(second[0].id, {
      id: second[0].id,
      approved: false,
      actor: "human",
      reason: "not allowed",
      at: Date.now(),
    });
    const [denied] = await deniedExecution;
    expect(denied.isError).toBe(true);
    expect(denied.error?.code).toBe("APPROVAL_REJECTED");
    expect(denied.content).toContain("not allowed");
    expect(tool.calls).toBe(1);

    dispose();
    expect(registry.settings().approvalHandler).toBe(previous);
    expect(registry.approvalChannel()).toBe("unavailable");
    const [afterDispose] = await registry.execute(sessionId, [
      { id: "call-after-dispose", name: tool.name, args: {} },
    ]);
    expect(afterDispose.isError).toBe(true);
    expect(afterDispose.error?.code).toBe("APPROVAL_UNAVAILABLE");
    sub1.unsubscribe();
    sub2.unsubscribe();
  });

  it("guard never denies approval-requiring tools even when a broker handler is installed", async () => {
    const disposeBroker = bus.register<ToolPipelineContext>(
      TOOL_PRE_EXECUTE_EVENT,
      "bail",
      () => undefined
    );
    disposeBroker();
    const broker = new ApprovalBrokerService();
    (broker as any).bus = bus;
    registry.configure({
      guardMode: "never",
      workspaceRoot,
      approvalHandler: (request) => broker.handle(request),
      maxConcurrent: 1,
    });
    const tool = new ProbeApprovalTool();
    register(tool);
    const [result] = await registry.execute(sessionId, [
      { id: "call-never", name: tool.name, args: {} },
    ]);
    expect(result.isError).toBe(true);
    expect(result.error?.code).toBe("APPROVAL_REJECTED");
    expect(result.content).toContain("guard mode never");
    expect(tool.calls).toBe(0);
  });

  it("tells the end of a request that expires or is cleared, and fails its caller", async () => {
    const broker = new ApprovalBrokerService();
    (broker as any).bus = bus;
    const resolved: any[] = [];
    const live: string[] = [];
    const subscriptions = [
      bus.observable<any>(APPROVAL_RESOLVED_CHANNEL).subscribe((payload) => resolved.push(payload)),
      bus.observable<any>(SESSION_LIVE_CHANNEL).subscribe((change) => live.push(change.sessionId)),
    ];
    const request = () =>
      broker
        .request({
          tool: { name: "probe", description: "probe", parameters: { type: "object" } },
          call: { id: "call", name: "probe", args: {} },
          sessionId,
        } as any)
        .catch((error: Error) => error);

    broker.configure({ timeoutMs: 20 });
    const expired = request();
    const [{ id }] = broker.pending();
    expect(await expired).toMatchObject({ code: 503, message: expect.stringMatching(/ApprovalUnavailableError.*timed out/) });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(broker.pending()).toEqual([]);
    expect(resolved).toEqual([expect.objectContaining({ id, request: expect.objectContaining({ id, sessionId }) })]);
    expect(resolved[0].decision).toBeUndefined();
    expect(live).toEqual([sessionId, sessionId]);

    broker.configure({ timeoutMs: 0 });
    const cleared = request();
    broker.clear();
    expect(await cleared).toMatchObject({ code: 503, message: expect.stringContaining("ApprovalUnavailableError") });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(broker.list()).toEqual([]);
    expect(resolved).toHaveLength(2);
    expect(live).toHaveLength(4);
    subscriptions.forEach((subscription) => subscription.unsubscribe());
  });

  it.each(["a listener asks", "the tool asks"])("ends the request of a stopped turn and never runs the tool (%s)", async (who) => {
    const broker = new ApprovalBrokerService();
    (broker as any).bus = bus;
    disposers.push(broker.install(registry as any));
    if (who === "a listener asks") {
      disposers.push(
        bus.register<ToolPipelineContext>(TOOL_PRE_EXECUTE_EVENT, "bail", (payload) => {
          payload.ask = { reason: "a hook wants it" };
        })
      );
    }
    const tool = new ProbeApprovalTool();
    // Without a need of its own, only the listener asks.
    if (who === "a listener asks") (tool as { requiresApproval: boolean }).requiresApproval = false;
    register(tool);
    const live: string[] = [];
    const watch = bus.observable<any>(SESSION_LIVE_CHANNEL).subscribe((change) => live.push(change.sessionId));
    const controller = new AbortController();
    const running = registry.execute(sessionId, [{ id: "call-stop", name: tool.name, args: {} }], { signal: controller.signal });
    for (let turn = 0; turn < 200 && broker.pending().length === 0; turn += 1) await new Promise((resolve) => setImmediate(resolve));
    expect(broker.pending()).toHaveLength(1);
    live.length = 0;
    controller.abort("stopped");
    const [result] = await running;
    watch.unsubscribe();
    expect(broker.pending()).toEqual([]);
    expect(live).toContain(sessionId);
    expect(result).toMatchObject({ isError: true, error: { name: "ToolCancelledError" } });
    expect(tool.calls).toBe(0);

    // A turn that is already stopped asks nothing.
    await expect(
      broker.request({ call: { id: "late", name: tool.name, args: {} }, tool: tool.definition(), sessionId, signal: controller.signal })
    ).rejects.toThrow("was cancelled");
    expect(broker.pending()).toEqual([]);
  });

  it("createGuardListener treats a handler exception as APPROVAL_UNAVAILABLE", async () => {
    const listener = createGuardListener("ask", async () => {
      throw new Error("broker offline");
    });
    const payload: ToolPipelineContext = {
      call: { id: "call", name: "probe", args: {} },
      tool: {
        name: "probe",
        description: "probe",
        parameters: { type: "object" },
        requiresApproval: true,
      },
    };
    const decided = (await listener(payload, async (value) => value)) as ToolPipelineContext;
    expect(decided.decision?.kind).toBe("deny");
    expect(decided.decision?.code).toBe("APPROVAL_UNAVAILABLE");
    expect(decided.decision?.reason).toContain("approval-capable surface");
  });
});
