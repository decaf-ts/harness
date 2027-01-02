import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentLoopService, type LlmServiceLike } from "../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { CostService } from "../../../src/backend/core/cost/CostService";
import type { LlmChunkHandler } from "../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse, LlmUsage } from "../../../src/backend/core/llm/interfaces";
import { LlmRoutingService } from "../../../src/backend/core/ai/routing/LlmRoutingService";
import { latestTurnState } from "../../../src/backend/core/session/turnTracking";
import { projectSessionTurns } from "../../../src/shared/session/projections/turns";
import type { SessionEvent } from "../../../src/shared/session/models";

const PROVIDER = "acme";
const MODEL = "acme-chat";
const PRICE = { inputPerMillion: 2, outputPerMillion: 4, currency: "USD" } as const;

class ScriptedLlm implements LlmServiceLike {
  readonly modelName = MODEL;
  readonly requests: LlmRequest[] = [];
  readonly emitted: Promise<void>;
  private markEmitted!: () => void;

  constructor(
    private readonly script:
      | { kind: "partial"; usage: LlmUsage; text?: string; reasoning?: string; toolDelta?: boolean }
      | { kind: "reply"; text: string; usage: LlmUsage }
  ) {
    this.emitted = new Promise<void>((resolve) => (this.markEmitted = resolve));
  }

  async stream(request: LlmRequest, onChunk: LlmChunkHandler): Promise<LlmResponse> {
    this.requests.push(request);
    if (this.script.kind === "reply") {
      await onChunk({ type: "text-delta", text: this.script.text });
      return {
        message: { id: `assistant-${randomUUID()}`, role: "assistant", content: this.script.text },
        usage: this.script.usage,
        finishReason: "stop",
        logprobs: [],
      };
    }
    if (this.script.reasoning) await onChunk({ type: "reasoning-delta", text: this.script.reasoning });
    if (this.script.text) {
      for (const piece of this.script.text.split(/(?<= )/)) {
        await onChunk({ type: "text-delta", text: piece });
      }
    }
    if (this.script.toolDelta) {
      await onChunk({
        type: "tool-call-delta",
        index: 0,
        id: "call-cut",
        name: "echo",
        argumentsDelta: '{"text":"not whole',
      });
    }
    await onChunk({ type: "usage", usage: this.script.usage });
    this.markEmitted();
    await new Promise<never>((_resolve, reject) => {
      if (request.signal?.aborted) return reject(new Error("aborted"));
      request.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    });
  }
}

describe("Stop keeps what the turn already had", () => {
  const workspaceRoot = process.cwd();
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let cost: CostService;
  let loop: AgentLoopService;
  let sessionId: string;
  let alias: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    alias = `harness-stop-two-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias });
    tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot, approvalHandler: undefined, maxConcurrent: 1 });
    cost = new CostService();
    cost.initialize({
      bus,
      sessions,
      providers: [{ id: PROVIDER, models: [{ provider: PROVIDER, model: MODEL, pricing: { ...PRICE } }] }],
    });
    loop = new AgentLoopService();
    const session = await sessions.createSession({ title: "stop two", model: MODEL });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    cost.dispose();
    bus.clear();
    Adapter.unregister(alias);
  });

  const model = { provider: PROVIDER, model: MODEL };
  const inputOf = (events: SessionEvent[]): string[] =>
    events
      .filter((event) => event.type === "user/message")
      .map((event) => String(event.payload?.["id"] ?? ""));

  it("stores the message once even when its signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const llm = new ScriptedLlm({ kind: "reply", text: "never", usage: { inputTokens: 1, outputTokens: 1 } });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await loop.runTurn(
        sessionId,
        { id: "u-early", content: "do not lose me" },
        { llm, model, signal: controller.signal }
      );
      expect(result.cancelled).toBe(true);
      expect(result.finishReason).toBe("aborted");
    }
    const history = await sessions.history(sessionId);
    expect(inputOf(history)).toEqual(["u-early"]);
    expect(history.find((event) => event.type === "user/message")?.payload?.["content"]).toBe("do not lose me");
    expect(llm.requests).toHaveLength(0);
  });

  it("stores the message when Stop arrives during the pre-step hook, and no request is sent", async () => {
    let abort = false;
    const controller = new AbortController();
    const undo = bus.register("agent/pre-step", "waterfall", (payload: any) => {
      if (!abort) {
        abort = true;
        controller.abort();
      }
      return payload;
    });
    try {
      const llm = new ScriptedLlm({ kind: "reply", text: "never", usage: { inputTokens: 1, outputTokens: 1 } });
      const result = await loop.runTurn(
        sessionId,
        { id: "u-pre", content: "written before stopping" },
        { llm, model, signal: controller.signal }
      );
      expect(result.cancelled).toBe(true);
      expect(result.events.map((event) => event.type)).toEqual([
        "turn/start",
        "step/start",
        "user/message",
        "step/end",
        "turn/end",
      ]);
      expect(llm.requests).toHaveLength(0);
      const history = await sessions.history(sessionId);
      expect(inputOf(history)).toEqual(["u-pre"]);
      expect(history.some((event) => event.type === "system/message")).toBe(false);
      expect(history.some((event) => event.type === "request/header")).toBe(false);
    } finally {
      undo();
    }
  });

  it("stores the partial answer as interrupted, without a cut tool call, and sends it next time", async () => {
    const controller = new AbortController();
    const usage = { inputTokens: 8, outputTokens: 4, totalTokens: 12 };
    const llm = new ScriptedLlm({
      kind: "partial",
      text: "Half an answer ",
      reasoning: "weighing options",
      toolDelta: true,
      usage,
    });
    const running = loop.runTurn(
      sessionId,
      { id: "u-half", content: "explain" },
      { llm, model, signal: controller.signal }
    );
    await llm.emitted!;
    controller.abort();
    const result = await running;
    expect(result.cancelled).toBe(true);
    expect(result.finishReason).toBe("aborted");

    const history = await sessions.history(sessionId);
    const assistant = history.filter((event) => event.type === "assistant/message");
    expect(assistant).toHaveLength(1);
    expect(assistant[0]!.payload["interrupted"]).toBe(true);
    const message = assistant[0]!.payload["message"];
    expect(message.content).toEqual([
      { type: "reasoning", text: "weighing options" },
      { type: "text", text: "Half an answer " },
    ]);
    expect(message.toolCalls).toBeUndefined();

    const derived = await sessions.deriveMessages(sessionId);
    expect(derived.filter((entry) => entry.role !== "system").map((entry) => entry.role)).toEqual(["user", "assistant"]);
    const derivedAssistant = derived.find((entry) => entry.role === "assistant")!;
    expect(JSON.stringify(derivedAssistant)).toContain("Half an answer ");
    expect(JSON.stringify(derivedAssistant)).not.toContain("not whole");

    expect(cost.rows(sessionId)).toHaveLength(1);
    const row = cost.rows(sessionId)[0]!;
    expect(row.inputTokens).toBe(8);
    expect(row.outputTokens).toBe(4);
    expect(row.totalCost).toBeCloseTo((8 * 2) / 1_000_000 + (4 * 4) / 1_000_000, 12);
    const turnEnd = history.filter((event) => event.type === "turn/end").at(-1)!;
    expect(turnEnd.payload["usage"]).toMatchObject({ inputTokens: 8, outputTokens: 4, totalTokens: 12 });
    const turns = projectSessionTurns(history, { sessionId });
    expect(turns.at(-1)?.usage.inputTokens).toBe(8);
    expect(turns.at(-1)?.usage.outputTokens).toBe(4);

    const next = new ScriptedLlm({ kind: "reply", text: "the rest", usage: { inputTokens: 9, outputTokens: 2 } });
    await loop.runTurn(sessionId, { id: "u-go-on", content: "go on" }, { llm: next, model });
    expect(next.requests).toHaveLength(1);
    const sent = next.requests[0]!.messages.filter((entry) => entry.role !== "system");
    expect(sent.map((entry) => entry.role)).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(sent[1])).toContain("Half an answer ");
    expect(JSON.stringify(sent[1])).not.toContain("not whole");
    expect(JSON.stringify(sent[1])).not.toContain("toolCalls");
    expect(cost.rows(sessionId)).toHaveLength(2);
  });

  it("stores no assistant message when nothing visible had streamed", async () => {
    const controller = new AbortController();
    const llm = new ScriptedLlm({
      kind: "partial",
      toolDelta: true,
      usage: { inputTokens: 3, outputTokens: 1, totalTokens: 4 },
    });
    const running = loop.runTurn(
      sessionId,
      { id: "u-tool-only", content: "do it" },
      { llm, model, signal: controller.signal }
    );
    await llm.emitted!;
    controller.abort();
    const result = await running;
    expect(result.cancelled).toBe(true);
    const history = await sessions.history(sessionId);
    expect(history.filter((event) => event.type === "assistant/message")).toEqual([]);
  });

  /** Answers by model: some chunks, then an error, or a wait for the stop. */
  const byModel = (script: Record<string, { chunks: Array<Record<string, any>>; fail?: boolean }>) => {
    let waiting!: () => void;
    const held = new Promise<void>((resolve) => (waiting = resolve));
    const llm: LlmServiceLike = {
      modelName: MODEL,
      async stream(request: LlmRequest, onChunk: LlmChunkHandler): Promise<LlmResponse> {
        const { chunks, fail } = script[request.model]!;
        for (const chunk of chunks) await onChunk(chunk as never);
        if (fail) throw new Error("429 rate limit");
        waiting();
        return new Promise((_resolve, reject) =>
          request.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true })
        );
      },
    };
    return { llm, held };
  };
  const stopped = async (
    using: ReturnType<typeof byModel>,
    selection: { provider?: string; model: string } | string = model
  ): Promise<SessionEvent[]> => {
    const controller = new AbortController();
    const running = loop.runTurn(sessionId, "explain", { llm: using.llm, model: selection as never, signal: controller.signal });
    await using.held;
    controller.abort();
    expect((await running).cancelled).toBe(true);
    return (await sessions.history(sessionId)).filter((event) => event.type === "assistant/message");
  };

  it("gives a stopped answer of the fallback provider its provider, model and cost, and none of the first text", async () => {
    const routing = Service.get<LlmRoutingService>("harness-ai-routing");
    const undo = routing.initialize({ bus, sessions });
    routing.setGlobalPolicy({ fallback: { provider: "second", model: "second-chat" } });
    try {
      const answers = await stopped(
        byModel({
          [MODEL]: { chunks: [{ type: "text-delta", text: "from the first" }], fail: true },
          "second-chat": {
            chunks: [{ type: "text-delta", text: "from the second" }, { type: "usage", usage: { inputTokens: 5, outputTokens: 2 } }],
          },
        })
      );
      expect(answers).toHaveLength(1);
      expect(answers[0]!.payload).toMatchObject({ provider: "second", model: "second-chat", interrupted: true });
      expect(answers[0]!.payload["message"].content).toEqual([{ type: "text", text: "from the second" }]);
      expect(cost.rows(sessionId)).toMatchObject([{ provider: "second", model: "second-chat", inputTokens: 5 }]);
    } finally {
      routing.setGlobalPolicy({});
      undo();
    }
  });

  it("stores no answer that has only blanks", async () => {
    expect(
      await stopped(byModel({ [MODEL]: { chunks: [{ type: "reasoning-delta", text: " \n" }, { type: "text-delta", text: "\n" }] } }))
    ).toEqual([]);
  });

  it("names the provider that was asked on a stopped answer", async () => {
    const [answer] = await stopped(byModel({ [MODEL]: { chunks: [{ type: "text-delta", text: "half" }] } }));
    expect(answer!.payload).toMatchObject({ provider: PROVIDER, model: MODEL });
  });

  it("marks a message whose turn never began as stopped", async () => {
    await loop.runTurn(sessionId, { id: "u-never", content: "wait" }, { llm: byModel({}).llm, model, signal: AbortSignal.abort() });
    const [stored] = await sessions.history(sessionId);
    expect(stored).toMatchObject({ type: "user/message", payload: { id: "u-never", stopped: true } });
  });

  it("closes: keeps the partial answer, leaves the turn open for a restart, and begins no other", async () => {
    const { llm, held } = byModel({ [MODEL]: { chunks: [{ type: "text-delta", text: "half" }] } });
    const running = loop.runTurn(sessionId, { id: "u-run", content: "run" }, { llm, model });
    await held;
    const scheduled = loop.runTurn(sessionId, { id: "u-next", content: "next" }, { llm, model });
    await loop.closeTurns();
    expect((await running).cancelled).toBe(true);
    expect((await scheduled).cancelled).toBe(true);
    const history = await sessions.history(sessionId);
    expect(inputOf(history)).toEqual(["u-run"]);
    expect(history.find((event) => event.type === "assistant/message")?.payload).toMatchObject({ interrupted: true });
    expect(history.some((event) => event.type === "turn/end")).toBe(false);
    expect(latestTurnState(history)).toBe("open");
  });

  it("closes in time although a turn ignores the stop", async () => {
    let entered!: () => void;
    const held = new Promise<void>((resolve) => (entered = resolve));
    const llm: LlmServiceLike = {
      modelName: MODEL,
      stream: () => {
        entered();
        return new Promise(() => undefined);
      },
    };
    void loop.runTurn(sessionId, "run", { llm, model });
    await held;
    const started = Date.now();
    await loop.closeTurns(200);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("does not run a turn whose signal aborted while it waited in the queue", async () => {
    const firstController = new AbortController();
    const first = new ScriptedLlm({
      kind: "partial",
      text: "first partial",
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    const running = loop.runTurn(
      sessionId,
      { id: "u-run", content: "run" },
      { llm: first, model, signal: firstController.signal }
    );
    await first.emitted;
    const queuedController = new AbortController();
    const queuedLlm = new ScriptedLlm({
      kind: "reply",
      text: "must not run",
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    const queued = loop.runTurn(
      sessionId,
      { id: "u-queued", content: "queued" },
      { llm: queuedLlm, model, signal: queuedController.signal }
    );
    queuedController.abort();
    firstController.abort();
    expect((await running).cancelled).toBe(true);
    const result = await queued;
    expect(result.cancelled).toBe(true);
    expect(result.finishReason).toBe("aborted");
    expect(queuedLlm.requests).toHaveLength(0);
    const history = await sessions.history(sessionId);
    expect(inputOf(history)).toEqual(["u-run", "u-queued"]);
    const queuedInput = history.find(
      (event) =>
        event.type === "user/message" &&
        (event.payload as Record<string, any>)["id"] === "u-queued"
    );
    expect((queuedInput?.payload as Record<string, any>)?.["stopped"]).toBe(
      true
    );
  });

  it("uses the conversation's reasoning effort on turns without an explicit one", async () => {
    await sessions.updateSession(sessionId, { reasoningEffort: "high" });
    const llm = new ScriptedLlm({
      kind: "reply",
      text: "with effort",
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    await loop.runTurn(
      sessionId,
      { id: "u-effort", content: "think" },
      { llm, model }
    );
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]?.reasoning).toEqual({ effort: "high" });
  });
});
