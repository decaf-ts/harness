import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import type { AgentTurnOptions } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/LlmService";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

describe("the token count of an agentic run", () => {
  const alias = `harness-agentic-usage-${randomUUID()}`;
  const sessions = new SessionLogService();

  beforeAll(async () => {
    await sessions.initialize({ adapter: "ram", alias });
  });
  afterAll(() => {
    Adapter.unregister(alias);
  });

  it("counts the cached tokens when the provider sends no total", async () => {
    const response: LlmResponse = {
      message: { id: "answer", role: "assistant", content: "ok" },
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 100, cacheWriteTokens: 20 },
      finishReason: "stop",
      logprobs: [],
    };
    const service = new AgenticRunService();
    service.initialize({
      llm: { modelName: "fake", stream: async () => response } as any,
      sessions,
      agents: {
        async runTurn(_sessionId: string, _prompt: string, options: AgentTurnOptions = {}) {
          return { response: await options.wrapClient!(options.llm!).stream({ messages: [] } as unknown as LlmRequest, () => {}) };
        },
      } as any,
      profiles: {
        runtimeForRun: async (agentId: string) => ({
          agentId, name: "Root", systemPrompt: "root", revision: 1,
          route: { provider: "fake", model: "fake" }, reserves: [],
          toolsMode: "all", tools: [], skills: [], useMemory: true, projectInstructions: true,
        }),
      } as any,
      hierarchies: { resolve: async () => undefined, resolveByRoot: async () => undefined } as any,
      tools: { register: () => () => {} } as any,
      maxDepth: 1,
    });

    const view = await service.start({ rootAgentId: "root", prompt: "go", wait: true });

    expect(view.usage.totalTokens).toBe(135);
  });
});
