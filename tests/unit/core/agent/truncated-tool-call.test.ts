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

  it("leaves an answer that kept only reasoning out of the next openai-completions request", () => {
    const body = buildOpenAiRequestBody({ provider: "cut", baseUrl: "https://provider.invalid", model: "m" }, {
      messages: [
        { id: "u", role: "user", content: "write it" },
        { id: "a", role: "assistant", content: [{ type: "reasoning", text: "so" }], reasoningContent: "so" },
        { id: "v", role: "user", content: "again" },
      ],
    });
    expect((body["messages"] as Array<{ role: string }>).map((message) => message.role)).toEqual(["user", "user"]);
  });
});
