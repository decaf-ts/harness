import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { SubagentService } from "../../../../src/backend/core/subagent/SubagentService";
import {
  SUBAGENT_SPAWN_TOOL_NAME,
  registerSubagentTools,
} from "../../../../src/backend/core/tools/builtin/subagent.tools";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("");
}

describe("Agent loop delegation through the subagent tools (RAM session log)", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let mock: MockLlmService;
  let subagents: SubagentService;
  let adapterAlias: string;
  let disposers: Array<() => void>;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-subagent-tools-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    new LlmSelector();
    loop = new AgentLoopService();

    mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [
        {
          toolCalls: [
            {
              id: "call-spawn-1",
              name: SUBAGENT_SPAWN_TOOL_NAME,
              arguments: JSON.stringify({ prompt: "child task", label: "kid" }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 3, outputTokens: 1 },
        },
        {
          text: "child reply text",
          finishReason: "stop",
          usage: { inputTokens: 2, outputTokens: 2 },
        },
        {
          text: "parent final answer",
          finishReason: "stop",
          usage: { inputTokens: 4, outputTokens: 2 },
        },
      ],
    });

    subagents = new SubagentService();
    disposers = [];
    disposers.push(subagents.initialize({ sessions, agents: loop, llm: mock }));
    disposers.push(
      registerSubagentTools(tools, {
        subagents,
        agents: loop,
        llm: mock,
      })
    );
  });

  afterEach(() => {
    while (disposers.length) {
      const dispose = disposers.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  it("runs subagent_spawn from the parent turn and feeds the child reply back", async () => {
    const parent = await sessions.createSession({
      title: "delegating parent",
      model: "mock-model",
    });

    const result = await loop.runTurn(parent.sessionId, "delegate to a child", {
      llm: mock,
      model: "mock-model",
    });

    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(2);

    const history = await sessions.history(parent.sessionId);
    const toolCall = history.find((event) => event.type === "tool/call");
    expect(toolCall?.payload.call?.name).toBe(SUBAGENT_SPAWN_TOOL_NAME);

    const toolResult = history.find((event) => event.type === "tool/result");
    expect(toolResult).toBeDefined();
    const payload = toolResult?.payload as Record<string, any>;
    const childSessionId = payload.result?.meta?.childSessionId as string;

    expect(typeof childSessionId).toBe("string");
    expect(payload.result?.isError).toBe(false);
    expect(payload.result?.content).toContain(
      `child session: ${childSessionId}`
    );
    expect(payload.result?.content).toContain("child reply text");
    expect(payload.result?.meta?.provider).toBe("spawn");
    expect(payload.result?.meta?.parentSessionId).toBe(parent.sessionId);

    const child = await sessions.getSession(childSessionId);
    expect(child.sessionId).toBe(childSessionId);
    const listed = await sessions.listSessions();
    expect(listed.map((session) => session.sessionId)).toContain(
      childSessionId
    );

    const childHistory = await sessions.history(childSessionId);
    const childUser = childHistory
      .filter((event) => event.type === "user/message")
      .map((event) => event.payload.content ?? event.payload.message?.content);
    expect(childUser).toContain("child task");
    const childAssistant = childHistory
      .filter((event) => event.type === "assistant/message")
      .map((event) => messageText(event.payload.message?.content));
    expect(childAssistant).toContain("child reply text");
  });
});
