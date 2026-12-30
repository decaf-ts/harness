import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { Tool } from "../../../../src/backend/core/tools/Tool";
import { WorkflowReadonlyService } from "../../../../plugins/workflow/src/backend/services/WorkflowReadonlyService";
import { vi, describe, it, expect } from "vitest";

vi.hoisted(() => {
  process.env.WORKFLOW__READONLY__WRITE_TOOLS = "ask_user_question";
});

class AskTool extends Tool {
  readonly name = "ask_user";
  override readonly aliases = ["ask_user_question"];
  readonly description = "Ask";
  readonly parameters = { type: "object" };
  runs = 0;
  async execute() {
    this.runs += 1;
    return "ran";
  }
}

async function setup() {
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  await sessions.initialize({
    adapter: "ram",
    alias: `workflow-readonly-alias-${randomUUID()}`,
  });
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: process.cwd(),
    maxConcurrent: 1,
  });
  (tools as any).bus = bus;
  (tools as any).sessions = sessions;
  (tools as any).secrets = { redact: async (_id: string, value: unknown) => value };
  const tool = new AskTool();
  const disposeTool = tools.register(tool);
  const readonly = new WorkflowReadonlyService();
  (readonly as any).bus = bus;
  (readonly as any).tools = tools;
  const disposeGuard = readonly.install();
  const session = await sessions.createSession({ title: "readonly alias" });
  readonly.markReadonly(session.sessionId);
  return {
    tools,
    tool,
    readonly,
    sessionId: session.sessionId,
    dispose: () => {
      disposeGuard();
      disposeTool();
      bus.clear();
    },
  };
}

describe("WorkflowReadonlyService old alias rule", () => {
  it("keeps a deny rule written for the old alias matching the canonical call", async () => {
    const context = await setup();
    try {
      expect(context.readonly.isWriteTool("ask_user")).toBe(true);
      expect(context.readonly.isWriteTool("ask_user_question")).toBe(true);
      const [canonical, alias] = await context.tools.execute(context.sessionId, [
        { id: "c1", name: "ask_user", args: {} },
        { id: "c2", name: "ask_user_question", args: {} },
      ]);
      expect(canonical.error?.code).toBe("READONLY_MODE");
      expect(alias.error?.code).toBe("READONLY_MODE");
      expect(context.tool.runs).toBe(0);
    } finally {
      context.dispose();
    }
  });
});
