import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { Tool } from "../../../../src/backend/core/tools/Tool";
import {
  TOOL_PRE_EXECUTE_EVENT,
  type ToolGuardMode,
  type ToolPipelineContext,
} from "../../../../src/backend/core/tools/pipeline";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

class ProbeTool extends Tool {
  override readonly name: string = "probe_ask_tool";
  readonly description = "probe";
  readonly parameters = { type: "object", properties: {} };
  calls = 0;
  async execute() {
    this.calls += 1;
    return { content: "ran" };
  }
}

class GuardedProbeTool extends ProbeTool {
  override readonly name = "guarded_probe_ask_tool";
  override readonly requiresApproval = true;
}

describe("pending ask on the pre-execute channel", () => {
  let bus: EventBus;
  let registry: ToolRegistry;
  let sessionId: string;
  let asked: Array<string | undefined>;
  const disposers: Array<() => void> = [];

  afterEach(() => {
    while (disposers.length) disposers.pop()!();
  });

  async function boot(
    guardMode: ToolGuardMode,
    answer: boolean | undefined,
    tool: ProbeTool,
    later?: (payload: ToolPipelineContext) => ToolPipelineContext | undefined
  ) {
    bus = new EventBus();
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: `ask-${randomUUID()}` });
    registry = new ToolRegistry();
    (registry as any).bus = bus;
    (registry as any).sessions = sessions;
    // A listener that asks, registered before the guard, as the hook bridge is.
    disposers.push(
      bus.register(TOOL_PRE_EXECUTE_EVENT, "bail", ((payload: ToolPipelineContext) => {
        payload.ask = { reason: "hook says ask" };
      }) as any)
    );
    if (later) {
      disposers.push(bus.register(TOOL_PRE_EXECUTE_EVENT, "bail", later as any));
    }
    registry.configure({
      guardMode,
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
      approvalHandler:
        answer === undefined
          ? undefined
          : (request) => {
              asked.push(request.reason);
              return answer;
            },
    });
    disposers.push(registry.register(tool));
    sessionId = (await sessions.createSession({ title: "ask" })).sessionId;
  }

  const run = async (tool: ProbeTool) =>
    (await registry.execute(sessionId, [{ id: "c1", name: tool.name, args: {} }]))[0];

  beforeEach(() => {
    asked = [];
  });

  it("never asks when a later listener denies", async () => {
    const tool = new ProbeTool();
    await boot("auto", true, tool, (payload) => ({
      ...payload,
      decision: { kind: "deny", reason: "later deny", code: "LATER" },
    }));
    const result = await run(tool);
    expect(result.error?.code).toBe("LATER");
    expect(asked).toEqual([]);
    expect(tool.calls).toBe(0);
  });

  it.each(["auto", "ask"] as ToolGuardMode[])(
    "asks exactly once, with the reason, under guard mode %s",
    async (mode) => {
      const tool = new GuardedProbeTool();
      await boot(mode, true, tool);
      const result = await run(tool);
      expect(result.isError).toBeFalsy();
      expect(asked).toEqual(["hook says ask"]);
      expect(tool.calls).toBe(1);
    }
  );

  it("denies on a rejected ask and fails closed without a handler", async () => {
    const rejected = new ProbeTool();
    await boot("auto", false, rejected);
    expect((await run(rejected)).error?.code).toBe("APPROVAL_REJECTED");
    disposers.pop()!();

    const unavailable = new ProbeTool();
    await boot("auto", undefined, unavailable);
    expect((await run(unavailable)).error?.code).toBe("APPROVAL_UNAVAILABLE");
    expect(unavailable.calls).toBe(0);
  });
});
