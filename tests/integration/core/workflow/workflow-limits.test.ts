import "reflect-metadata";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import type {
  WorkflowCostRowLike,
  WorkflowCostSink,
} from "../../../../src/backend/core/workflow/executor";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { bootStudioWorkflowUnit, type StudioWorkflowUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

function reply(text: string): LlmResponse {
  return {
    message: { id: "m", role: "assistant", content: text },
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    finishReason: "stop",
    logprobs: [],
  };
}

function fakeLlm(
  handler: (request: LlmRequest, call: number) => Promise<LlmResponse>
): { llm: LlmServiceLike; stream: Mock; calls: () => number } {
  let count = 0;
  const stream = vi.fn(
    async (request: LlmRequest, _onChunk: LlmChunkHandler) => {
      count += 1;
      return handler(request, count);
    }
  );
  return {
    llm: { provider: "deepseek", modelName: "deepseek-chat", stream } as LlmServiceLike,
    stream,
    calls: () => count,
  };
}

function costOf(
  row: Partial<WorkflowCostRowLike> = {}
): WorkflowCostSink & { record: Mock } {
  const record = vi.fn(() => ({
    totalCost: 0.25,
    inputCost: 0.1,
    outputCost: 0.15,
    currency: "USD",
    inputTokens: 10,
    outputTokens: 5,
    priceKnown: true,
    ...row,
  }));
  return { record };
}

function llmDocument(
  config: Record<string, unknown> = {},
  extra: Partial<WorkflowDocument> = {}
): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      {
        id: "llm",
        kind: "llm",
        prompt: "Say hi",
        provider: "deepseek",
        model: "deepseek-chat",
        ...(Object.keys(config).length ? { config } : {}),
      },
      { id: "notify", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "notify" },
    ],
    entry: "trigger",
    ...extra,
  };
}

async function until(predicate: () => boolean, limit = 200): Promise<void> {
  for (let i = 0; i < limit && !predicate(); i++) {
    await vi.advanceTimersByTimeAsync(1);
  }
}

describe("Workflow block limits", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-limits");
  });

  afterEach(async () => {
    vi.useRealTimers();
    await unit.dispose();
  });

  it("tries again up to its number", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const created = await unit.workflows.create({
      name: "Retry flow",
      document: llmDocument({ retries: 2, retrySeconds: 30 }),
    });
    const { llm, stream, calls } = fakeLlm(async (_request, call) => {
      if (call < 3) throw new Error(`boom ${call}`);
      return reply("ok");
    });
    const cost = costOf();

    const runPromise = unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost }
    );
    await until(() => calls() >= 1);
    await vi.advanceTimersByTimeAsync(30_000);
    await until(() => calls() >= 2);
    await vi.advanceTimersByTimeAsync(30_000);
    const run = await runPromise;

    expect(run.status).toBe("succeeded");
    expect(stream).toHaveBeenCalledTimes(3);
    const block = run.results.find((entry) => entry.nodeId === "llm");
    expect(block?.attempts).toBe(3);
    expect(run.totalCost).toBeCloseTo(0.25);
    const events = await unit.workflows.listRunEvents(run.id);
    const retries = events.filter((entry) => entry.type === "workflow/block-retry");
    expect(retries).toHaveLength(2);
    expect(retries.map((entry) => entry.payload.attempt)).toEqual([1, 2]);
    expect(retries.map((entry) => entry.payload.of)).toEqual([3, 3]);
    expect(retries.map((entry) => entry.payload.waitSeconds)).toEqual([30, 30]);
  });

  it("a block that takes too long fails", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const created = await unit.workflows.create({
      name: "Slow flow",
      document: llmDocument({ timeoutMinutes: 1 }),
    });
    const { llm, calls } = fakeLlm(() => new Promise<LlmResponse>(() => undefined));

    const runPromise = unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost: costOf() }
    );
    await until(() => calls() >= 1);
    await vi.advanceTimersByTimeAsync(60_000);
    const run = await runPromise;

    expect(run.status).toBe("failed");
    expect(run.error).toContain("This block took more than 1 minutes");
  });

  it("the limit of output reaches the model", async () => {
    const created = await unit.workflows.create({
      name: "Output flow",
      document: llmDocument({ maxOutputTokens: 500 }),
    });
    const { llm, stream } = fakeLlm(async () => reply("ok"));

    const run = await unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost: costOf() }
    );

    expect(run.status).toBe("succeeded");
    expect(stream.mock.calls[0]?.[0]).toMatchObject({ maxTokens: 500 });
  });

  it("a cap stops and names itself", async () => {
    // A block cap stops the block: no second call and the cap is named.
    const blockCap = await unit.workflows.create({
      name: "Block cap flow",
      document: llmDocument({ cap: 0.1, retries: 3, retrySeconds: 0 }),
    });
    const first = fakeLlm(async () => reply("ok"));
    const blockRun = await unit.workflows.run(
      blockCap.id,
      { input: "go" },
      { llm: first.llm, cost: costOf({ totalCost: 0.25 }) }
    );
    expect(blockRun.status).toBe("failed");
    expect(first.stream).toHaveBeenCalledTimes(1);
    expect(blockRun.error).toContain("The block reached its cap of 0.1");

    // The run cap stops the next block before its call.
    const runCap = await unit.workflows.create({
      name: "Run cap flow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "one", kind: "llm", prompt: "one", provider: "deepseek", model: "deepseek-chat" },
          { id: "two", kind: "llm", prompt: "two", provider: "deepseek", model: "deepseek-chat" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "one" },
          { from: "one", to: "two" },
          { from: "two", to: "notify" },
        ],
        entry: "trigger",
        capUsd: 0.25,
      },
    });
    const second = fakeLlm(async () => reply("ok"));
    const runCapRun = await unit.workflows.run(
      runCap.id,
      { input: "go" },
      { llm: second.llm, cost: costOf({ totalCost: 0.25 }) }
    );
    expect(runCapRun.status).toBe("failed");
    expect(second.stream).toHaveBeenCalledTimes(1);
    expect(runCapRun.error).toContain("The run reached its cap of 0.25");
    expect(runCapRun.results.find((entry) => entry.nodeId === "two")?.error).toContain(
      "The run reached its cap of 0.25"
    );

    // A price not known while a cap is set marks the run and goes on.
    const unknownCap = await unit.workflows.create({
      name: "Unknown price flow",
      document: llmDocument({ cap: 5 }),
    });
    const third = fakeLlm(async () => reply("ok"));
    const unknownRun = await unit.workflows.run(
      unknownCap.id,
      { input: "go" },
      { llm: third.llm, cost: costOf({ totalCost: 0.25, priceKnown: false }) }
    );
    expect(unknownRun.status).toBe("succeeded");
    expect(unknownRun.capUnknown).toBe(true);
  });

  it("a failure goes by its route", async () => {
    const created = await unit.workflows.create({
      name: "Failed route flow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "llm", kind: "llm", prompt: "go", provider: "deepseek", model: "deepseek-chat" },
          { id: "ok", kind: "notify", message: "ok {{last}}" },
          { id: "bad", kind: "notify", message: "bad {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm" },
          { from: "llm", to: "ok" },
          { from: "llm", to: "bad", branch: "failed" },
        ],
        entry: "trigger",
      },
    });
    const { llm } = fakeLlm(async () => {
      throw new Error("provider exploded");
    });

    const run = await unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost: costOf() }
    );

    expect(run.status).toBe("succeeded");
    const failed = run.results.find((entry) => entry.nodeId === "llm");
    expect(failed).toMatchObject({
      status: "failed",
      routed: true,
    });
    expect(failed?.output).toContain("provider exploded");
    expect(run.results.find((entry) => entry.nodeId === "ok")?.status).toBe("skipped");
    const routed = run.results.find((entry) => entry.nodeId === "bad");
    expect(routed?.status).toBe("succeeded");
    expect(routed?.output).toContain("provider exploded");
  });

  it("a success does not take the failed route", async () => {
    const created = await unit.workflows.create({
      name: "Success route flow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "llm", kind: "llm", prompt: "go", provider: "deepseek", model: "deepseek-chat" },
          { id: "ok", kind: "notify", message: "ok {{last}}" },
          { id: "bad", kind: "notify", message: "bad {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm" },
          { from: "llm", to: "ok" },
          { from: "llm", to: "bad", branch: "failed" },
        ],
        entry: "trigger",
      },
    });
    const { llm } = fakeLlm(async () => reply("fine"));

    const run = await unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost: costOf() }
    );

    expect(run.status).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "llm")?.status).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "ok")).toMatchObject({
      status: "succeeded",
      output: "ok fine",
    });
    expect(run.results.find((entry) => entry.nodeId === "bad")?.status).toBe("skipped");
  });

  it("an exit condition that is false is a failure", async () => {
    const created = await unit.workflows.create({
      name: "Exit flow",
      document: llmDocument({ exit: 'last == "ok"' }),
    });
    const { llm } = fakeLlm(async () => reply("no"));

    const run = await unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost: costOf() }
    );

    expect(run.status).toBe("failed");
    const block = run.results.find((entry) => entry.nodeId === "llm");
    expect(block?.status).toBe("failed");
    expect(block?.error).toContain("The exit condition was not met");
  });

  it("a cancel in the wait of a try ends the run", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const created = await unit.workflows.create({
      name: "Cancel retry flow",
      document: llmDocument({ retries: 1, retrySeconds: 60 }),
    });
    const { llm, stream, calls } = fakeLlm(async () => {
      throw new Error("boom");
    });

    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm, cost: costOf() }
    );
    await until(() => calls() >= 1);
    expect(stream).toHaveBeenCalledTimes(1);

    const cancelled = await unit.workflows.cancelRun(started.id, "stop now");
    await vi.advanceTimersByTimeAsync(0);
    const run = await unit.workflows.getRun(started.id);

    expect(cancelled.cancelled).toBe(true);
    expect(run.status).toBe("cancelled");
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it("an agent block that retries counts each try once, also for the cap", async () => {
    const agent = await unit.agents.create({
      name: "Limits agent",
      persona: "You answer briefly.",
      provider: "deepseek",
      model: "deepseek-chat",
    });
    const document = (config: Record<string, unknown>): WorkflowDocument => ({
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work", config },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "agent" },
        { from: "agent", to: "notify" },
      ],
      entry: "trigger",
    });
    const agenticKey = Symbol.for("harness-agentic-runs");
    const cache = (
      Injectables.getRegistry() as unknown as {
        cache: Record<symbol, { instance?: unknown }>;
      }
    ).cache;
    let tries = 0;
    const start = vi.fn(async (request: any) => {
      tries += 1;
      unit.cost.record({
        provider: "deepseek",
        model: "deepseek-chat",
        usage: { inputTokens: 1000, outputTokens: 0 },
        pricing: { inputPerMillion: 100, outputPerMillion: 0, currency: "USD" },
        runId: request.block.runId,
        blockId: request.block.blockId,
        agentId: request.rootAgentId,
      });
      return {
        status: "succeeded",
        content: tries === 1 ? "no" : "ok",
        usage: { inputTokens: 1000, outputTokens: 0, totalTokens: 1000 },
      };
    });
    delete cache[agenticKey];
    Injectables.register({ start }, agenticKey, { singleton: true }, true);
    try {
      const retried = await unit.workflows.create({
        name: "Agent retry flow",
        document: document({ retries: 1, retrySeconds: 0, exit: 'last == "ok"' }),
      });
      const run = await unit.workflows.run(retried.id, { input: "go" });
      expect(run.status).toBe("succeeded");
      expect(start).toHaveBeenCalledTimes(2);
      expect(run.totalCost).toBeCloseTo(0.2);
      expect(run.costByBlock.agent.calls).toBe(2);
      expect(run.costByBlock.agent.totalCost).toBeCloseTo(0.2);

      tries = 0;
      const capped = await unit.workflows.create({
        name: "Agent cap flow",
        document: document({
          retries: 1,
          retrySeconds: 0,
          exit: 'last == "ok"',
          cap: 0.15,
        }),
      });
      const cappedRun = await unit.workflows.run(capped.id, { input: "go" });
      expect(cappedRun.status).toBe("failed");
      expect(cappedRun.error).toContain("The block reached its cap of 0.15");
      expect(cappedRun.totalCost).toBeCloseTo(0.2);
      expect(cappedRun.costByBlock.agent.calls).toBe(2);
    } finally {
      delete cache[agenticKey];
    }
  });
});
