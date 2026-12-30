import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { buildOpenAiRequestBody } from "../../../../src/backend/core/llm/LlmService";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { Tool, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const ran: unknown[] = [];

class WriteTool extends Tool {
  override readonly name = "write";
  override readonly description = "Writes";
  override readonly parameters = { type: "object", properties: { text: { type: "string" } } };

  override async execute(args: Record<string, unknown>): Promise<ToolOutput> {
    ran.push(args);
    return { content: "written" };
  }
}

/** One answer whose tool arguments the token limit cut. */
class CutService extends (ChatCompletionsLlmService as new () => any) {
  resolveConfig(explicit: any): any {
    return {
      ...super.resolveConfig(explicit),
      apiKey: "key",
      fetch: async () =>
        new Response(
          `data: ${JSON.stringify({
            choices: [
              {
                delta: {
                  tool_calls: [{ index: 0, id: "c1", function: { name: "write", arguments: '{"text":"ha' } }],
                },
                finish_reason: "length",
              },
            ],
          })}\n\ndata: [DONE]\n\n`
        ),
    };
  }
}

describe("a tool call cut by the output token limit", () => {
  const alias = `truncated-${randomUUID()}`;
  let sessions: SessionLogService;
  let meter: TokenMeterService;
  const undo: Array<() => void> = [];

  beforeAll(async () => {
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    meter = new TokenMeterService();
    meter.initialize({ sessions });
    const tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot: process.cwd(), maxConcurrent: 1 });
    undo.push(tools.register(new WriteTool()));
    const selector = new LlmSelector();
    undo.push(
      selector.registerProvider({
        kind: "llm-provider",
        id: "cut",
        models: ["m"],
        baseUrl: "https://provider.invalid",
        service: CutService,
      })
    );
    await selector.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
  });

  afterAll(() => {
    undo.forEach((dispose) => dispose());
    meter.dispose();
    Adapter.unregister(alias);
  });

  it("is not run, also with openai-completions, and the turn says why", async () => {
    const { sessionId } = await sessions.createSession({ model: "m" });
    await expect(
      new AgentLoopService().runTurn(sessionId, "write it", { model: { provider: "cut", model: "m" } })
    ).rejects.toThrow(/output token limit.*write/s);
    expect(ran).toEqual([]);
    expect(JSON.stringify(await sessions.deriveMessages(sessionId))).not.toContain("toolCalls");
  });

  it("leaves an answer of only reasoning out of an openai-completions request, never an empty message", () => {
    const thought = (id: string): any => ({
      id,
      role: "assistant",
      content: [{ type: "reasoning", text: "so" }],
      reasoningContent: "so",
    });
    const sent = (messages: any[]): unknown =>
      buildOpenAiRequestBody({ provider: "p", baseUrl: "https://provider.invalid", model: "m" }, { messages })["messages"];
    const ask = { id: "u", role: "user" as const, content: "write it" };
    const again = { id: "v", role: "user" as const, content: "again" };
    const user = (content: string): unknown => ({ role: "user", content });

    expect(sent([ask, thought("a"), again])).toEqual([user("write it"), user("again")]);
    // As logs written before hold it, and with nothing but blanks.
    expect(sent([ask, { id: "a", role: "assistant", content: "" }, again])).toEqual([user("write it"), user("again")]);
    expect(sent([ask, { id: "a", role: "assistant", content: [{ type: "text", text: " \n" }] }, again])).toEqual([
      user("write it"),
      user("again"),
    ]);
    const call = { id: "c1", name: "write", arguments: "{}" };
    expect(
      sent([
        ask,
        { id: "a", role: "assistant", content: "", toolCalls: [call] },
        { id: "t", role: "tool", toolCallId: "c1", content: "written" },
        thought("b"),
        again,
      ])
    ).toEqual([
      user("write it"),
      { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "write", arguments: "{}" } }] },
      { role: "tool", content: "written", tool_call_id: "c1" },
      user("again"),
    ]);
  });
});
