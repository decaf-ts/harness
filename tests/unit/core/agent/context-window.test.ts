import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { BasicCompactionService } from "../../../../src/backend/core/session/BasicCompactionService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { SessionProjectionFold, resolveContextWindow } from "../../../../src/shared/session/projections/tokens";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

/** Answers every turn here: nothing is sent. */
class AnsweringService extends (ChatCompletionsLlmService as new () => any) {
  resolveConfig(explicit: any): any {
    return {
      ...super.resolveConfig(explicit),
      apiKey: "key",
      fetch: async () =>
        new Response(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 700, completion_tokens: 1 },
          })}\n\ndata: [DONE]\n\n`
        ),
    };
  }
}

describe("the context window follows the provider and the model", () => {
  const alias = `context-window-${randomUUID()}`;
  let sessions: SessionLogService;
  let selector: LlmSelector;
  let meter: TokenMeterService;
  let undo: Array<() => void>;

  beforeAll(async () => {
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    meter = new TokenMeterService();
    meter.initialize({ sessions });
    new ToolRegistry().configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });
    selector = new LlmSelector();
    undo = [
      ["small", { same: 1_000 }],
      ["large", { same: 500_000 }],
      ["silent", {}],
    ].map(([id, contextWindows]) =>
      selector.registerProvider({
        kind: "llm-provider",
        id: id as string,
        models: ["same"],
        baseUrl: "https://provider.invalid",
        contextWindows: contextWindows as Record<string, number>,
        service: AnsweringService,
      })
    );
    await selector.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
  });

  afterAll(() => {
    undo.forEach((dispose) => dispose());
    meter.dispose();
    Adapter.unregister(alias);
  });

  const run = (sessionId: string, provider: string) =>
    new AgentLoopService().runTurn(sessionId, "hello", { model: { provider, model: "same" } });
  const session = async (...providers: string[]): Promise<string> => {
    const { sessionId } = await sessions.createSession({ model: "same" });
    for (const provider of providers) await run(sessionId, provider);
    return sessionId;
  };
  const stated = async (sessionId: string): Promise<number[]> =>
    (await sessions.history(sessionId))
      .filter((event) => event.type === "request/context")
      .map((event) => event.payload.contextWindow);

  it("[C29-two-providers] reports each session by its own provider, also when replayed", async () => {
    for (const [provider, window] of [["small", 1_000], ["large", 500_000]] as const) {
      const id = await session(provider, provider);
      expect(await stated(id)).toEqual([window]);
      expect((await meter.pressure(id)).contextWindow).toBe(window);
      const replay = new SessionProjectionFold(id);
      for (const event of await sessions.history(id)) replay.apply(event);
      expect(replay.pressure().contextWindow).toBe(window);
    }
  });

  it("[C29-compaction] compacts by the window of the provider of the session", async () => {
    const compaction = new BasicCompactionService();
    compaction.initialize({ sessions, meter }, { thresholdOccupancy: 0.01, keepRecentMessages: 1 });
    try {
      const small = await compaction.evaluate(await session("small", "small"));
      const large = await compaction.evaluate(await session("large", "large"));
      expect([small.contextWindow, small.shouldCompact]).toEqual([1_000, true]);
      expect([large.contextWindow, large.shouldCompact]).toEqual([500_000, false]);
    } finally {
      compaction.dispose();
    }
  });

  it("[C29-fallback] uses the table for a model without a window, also after one that has it", async () => {
    const silent = await session("silent");
    expect(await stated(silent)).toEqual([]);
    expect((await meter.pressure(silent)).contextWindow).toBe(resolveContextWindow("same"));
    const moved = await session("small", "silent");
    expect(await stated(moved)).toEqual([1_000, resolveContextWindow("same")]);
    expect((await meter.pressure(moved)).contextWindow).toBe(resolveContextWindow("same"));
  });
});
