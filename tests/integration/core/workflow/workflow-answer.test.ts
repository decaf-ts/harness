import "reflect-metadata";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import {
  executeWorkflow,
  type WorkflowCostRowLike,
  type WorkflowCostSink,
  type WorkflowRoutingLike,
  type WorkflowSelectorLike,
} from "../../../../src/backend/core/workflow/executor";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { bootStudioWorkflowUnit, type StudioWorkflowUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FORM = JSON.stringify({
  type: "object",
  required: ["size", "confidence"],
  properties: {
    size: { type: "string", enum: ["S", "M", "L"] },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
});

function reply(text: string): LlmResponse {
  return {
    message: { id: "m", role: "assistant", content: text },
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    finishReason: "stop",
    logprobs: [],
  };
}

function fakeLlm(
  handler: (request: LlmRequest, call: number) => Promise<LlmResponse>,
  extra: Record<string, unknown> = {}
): {
  llm: LlmServiceLike;
  stream: ReturnType<typeof vi.fn>;
  requests: LlmRequest[];
} {
  let count = 0;
  const requests: LlmRequest[] = [];
  const stream = vi.fn(async (request: LlmRequest, _onChunk: LlmChunkHandler) => {
    count += 1;
    requests.push(request);
    return handler(request, count);
  });
  return {
    llm: {
      provider: "deepseek",
      modelName: "deepseek-chat",
      stream,
      ...extra,
    } as unknown as LlmServiceLike,
    stream,
    requests,
  };
}

function costOf(
  row: Partial<WorkflowCostRowLike> | ((call: number) => Partial<WorkflowCostRowLike>) = {}
): WorkflowCostSink & { record: ReturnType<typeof vi.fn> } {
  let call = 0;
  const record = vi.fn(() => {
    call += 1;
    const base = typeof row === "function" ? row(call) : row;
    return {
      totalCost: 0.25,
      inputCost: 0.1,
      outputCost: 0.15,
      currency: "USD",
      inputTokens: 10,
      outputTokens: 5,
      priceKnown: true,
      ...base,
    };
  });
  return { record };
}

interface FakeClientCall {
  provider: string;
  model: string;
}

function fakeSelector(
  handlers: Record<
    string,
    ((request: LlmRequest) => Promise<LlmResponse>) | "throw"
  >,
  models: Record<string, string[]> = {
    deepseek: ["deepseek-chat", "mini", "alt"],
    cheap: ["mini"],
    second: ["alt"],
  }
): {
  selector: WorkflowSelectorLike & {
    models(provider?: string): string[];
    defaultSelectionSnapshot?: { provider: string; model: string };
  };
  calls: FakeClientCall[];
} {
  const calls: FakeClientCall[] = [];
  const selector = {
    provider: "deepseek",
    modelName: "deepseek-chat",
    async clientFor(provider: string, model: string): Promise<LlmServiceLike> {
      return {
        provider,
        modelName: model,
        async stream(request: LlmRequest) {
          calls.push({ provider, model });
          const handler = handlers[`${provider}/${model}`] ?? handlers["*"];
          if (!handler || handler === "throw") {
            throw new Error(`provider ${provider} down`);
          }
          return handler(request);
        },
      } as unknown as LlmServiceLike;
    },
    models(provider?: string): string[] {
      return provider ? models[provider] ?? [] : Object.values(models).flat();
    },
  } as WorkflowSelectorLike & {
    models(provider?: string): string[];
    defaultSelectionSnapshot?: { provider: string; model: string };
  };
  return { selector, calls };
}

function fakeRouting(seen: Array<readonly { provider: string; model: string }[]> = []): WorkflowRoutingLike {
  return {
    async executeWithFallback(options) {
      seen.push(options.reserves ?? []);
      const chain = [
        options.selection!,
        ...(options.reserves ?? []),
      ];
      let lastError: unknown;
      for (const selection of chain) {
        try {
          const result = await options.execute(selection);
          return { result, selection };
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError;
    },
  };
}

describe("workflow answer form and block models", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-answer");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  async function createDocument(document: WorkflowDocument): Promise<string> {
    const created = await unit.workflows.create({ name: "Answer flow", document });
    return created.id;
  }

  it("an answer with another form is refused and tried again with its reason", async () => {
    const workflowId = await createDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { schema: FORM, retries: 1, retrySeconds: 0 },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "notify" },
      ],
      entry: "trigger",
    });
    const { llm, requests } = fakeLlm(async (_request, call) =>
      call === 1
        ? reply('{"size":"XL","confidence":0.5}')
        : reply('{"size":"M","confidence":0.9}')
    );
    const run = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm, cost: costOf() }
    );
    expect(run.status, JSON.stringify(run)).toBe("succeeded");
    const block = run.results.find((entry) => entry.nodeId === "llm-2");
    expect(block?.attempts).toBe(2);
    expect(block?.data).toEqual({ size: "M", confidence: 0.9 });
    expect(block?.output).toBe(
      JSON.stringify({ size: "M", confidence: 0.9 }, null, 2)
    );
    expect(block?.model).toBe("deepseek-chat");
    const systemOf = (index: number): string =>
      String(
        (requests[index]?.messages ?? []).find((entry) => entry.role === "system")
          ?.content ?? ""
      );
    expect(systemOf(0)).toContain("Answer only with JSON of this form:");
    expect(systemOf(1)).toContain("Your last answer was refused:");
    expect(systemOf(1)).toContain("size: expected one of");
  });

  it("the fields are read by the next block, a branch and the exit", async () => {
    const workflowId = await createDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { schema: FORM, exit: "last.confidence >= 0.8" },
        },
        { id: "ask", kind: "branch", condition: "last.confidence >= 0.8" },
        { id: "good", kind: "notify", message: "size={{last.size}}" },
        { id: "low", kind: "notify", message: "low={{last.confidence}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "ask" },
        { from: "ask", to: "good", branch: "true" },
        { from: "ask", to: "low", branch: "false" },
      ],
      entry: "trigger",
    });
    const { llm } = fakeLlm(async () => reply('{"size":"M","confidence":0.9}'));
    const run = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm, cost: costOf() }
    );
    expect(run.status, JSON.stringify(run)).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "good")?.output).toBe(
      "size=M"
    );
    expect(run.results.find((entry) => entry.nodeId === "low")?.status).toBe(
      "skipped"
    );
  });

  it("the fields are read after a gate", async () => {
    const workflowId = await createDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { schema: FORM },
        },
        { id: "gate", kind: "human", options: ["approve", "reject"] },
        { id: "ask", kind: "branch", condition: "last.confidence >= 0.8" },
        { id: "good", kind: "notify", message: "after={{last.size}}" },
        { id: "low", kind: "notify", message: "low" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "gate" },
        { from: "gate", to: "ask" },
        { from: "ask", to: "good", branch: "true" },
        { from: "ask", to: "low", branch: "false" },
      ],
      entry: "trigger",
    });
    const { llm } = fakeLlm(async () => reply('{"size":"L","confidence":0.95}'));
    const paused = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm, cost: costOf() }
    );
    expect(paused.status).toBe("awaiting_human");
    const run = await unit.workflows.resume(paused.id, { decision: "approve" });
    expect(run.status, JSON.stringify(run)).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "good")?.output).toBe(
      "after=L"
    );
  });

  it("the fields are read after a Merge by the id of the block", async () => {
    const workflowId = await createDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "fork", kind: "parallel" },
        {
          id: "llm-1",
          kind: "llm",
          prompt: "first",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { schema: FORM },
        },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "second",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { schema: FORM },
        },
        { id: "join", kind: "merge" },
        { id: "pick", kind: "branch", condition: "last.llm-2.confidence >= 0.8" },
        { id: "chosen", kind: "notify", message: "chosen={{last.llm-2.size}}" },
        { id: "other", kind: "notify", message: "other" },
      ],
      edges: [
        { from: "trigger", to: "fork" },
        { from: "fork", to: "llm-1" },
        { from: "fork", to: "llm-2" },
        { from: "llm-1", to: "join" },
        { from: "llm-2", to: "join" },
        { from: "join", to: "pick" },
        { from: "pick", to: "chosen", branch: "true" },
        { from: "pick", to: "other", branch: "false" },
      ],
      entry: "trigger",
    });
    const { llm } = fakeLlm(async (request) => {
      const user = String(
        (request.messages ?? []).find((entry) => entry.role === "user")?.content ?? ""
      );
      return user.includes("first")
        ? reply('{"size":"S","confidence":0.6}')
        : reply('{"size":"L","confidence":0.9}');
    });
    const run = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm, cost: costOf() }
    );
    expect(run.status, JSON.stringify(run)).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "chosen")?.output).toBe(
      "chosen=L"
    );
  });

  it("a low confidence goes by the route of a failure", async () => {
    const workflowId = await createDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { schema: FORM, exit: "last.confidence >= 0.8" },
        },
        { id: "next", kind: "notify", message: "next" },
        { id: "fallback", kind: "notify", message: "failed:{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "next" },
        { from: "llm-2", to: "fallback", branch: "failed" },
      ],
      entry: "trigger",
    });
    const { llm } = fakeLlm(async () => reply('{"size":"M","confidence":0.4}'));
    const run = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm, cost: costOf() }
    );
    expect(run.status, JSON.stringify(run)).toBe("succeeded");
    const block = run.results.find((entry) => entry.nodeId === "llm-2");
    expect(block?.status).toBe("failed");
    expect(block?.routed).toBe(true);
    expect(block?.error).toContain("The exit condition was not met");
    expect(run.results.find((entry) => entry.nodeId === "next")?.status).toBe(
      "skipped"
    );
    const fallback = run.results.find((entry) => entry.nodeId === "fallback");
    expect(fallback?.output).toContain("failed:");
    expect(fallback?.output).toContain("The exit condition was not met");
  });

  it("the models of the block are used: first, new tries, a provider that fails", async () => {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: {
            schema: FORM,
            retries: 1,
            retrySeconds: 0,
            models: { cheap: "cheap/mini", fallbacks: ["second/alt"] },
          },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "notify" },
      ],
      entry: "trigger",
    };
    const reservesSeen: Array<readonly { provider: string; model: string }[]> = [];
    const { selector, calls } = fakeSelector({
      "deepseek/deepseek-chat": async () =>
        reply('{"size":"XL","confidence":0.5}'),
      "cheap/mini": async () => reply('{"size":"M","confidence":0.8}'),
    });
    const run = await executeWorkflow(document, {
      input: "go",
      llm: selector,
      routing: fakeRouting(reservesSeen),
      cost: costOf(),
    });
    expect(run.status, JSON.stringify(run.state)).toBe("succeeded");
    expect(calls).toEqual([
      { provider: "deepseek", model: "deepseek-chat" },
      { provider: "cheap", model: "mini" },
    ]);
    expect(reservesSeen[0]).toEqual([{ provider: "second", model: "alt" }]);
    const block = run.state.results["llm-2"];
    expect(block?.data).toEqual({ size: "M", confidence: 0.8 });
    expect(block?.model).toBe("mini");

    const failed = fakeSelector({
      "deepseek/deepseek-chat": "throw",
      "second/alt": async () => reply('{"size":"L","confidence":0.9}'),
    });
    const withFallback = await executeWorkflow(
      {
        ...document,
        nodes: document.nodes.map((node) =>
          node.id === "llm-2"
            ? {
                ...node,
                config: {
                  schema: FORM,
                  models: { fallbacks: ["second/alt", "third/backup"] },
                },
              }
            : node
        ),
      },
      {
        input: "go",
        llm: failed.selector,
        routing: fakeRouting(),
        cost: costOf(),
      }
    );
    expect(withFallback.status, JSON.stringify(withFallback.state)).toBe("succeeded");
    expect(failed.calls).toEqual([
      { provider: "deepseek", model: "deepseek-chat" },
      { provider: "second", model: "alt" },
    ]);
    expect(withFallback.state.results["llm-2"]?.model).toBe("alt");
  });

  it("a model that no active provider has fails with its name", async () => {
    const { selector } = fakeSelector({});
    const run = await executeWorkflow(
      {
        nodes: [
          { id: "trigger", kind: "trigger" },
          {
            id: "llm-2",
            kind: "llm",
            prompt: "Classify",
            provider: "deepseek",
            model: "ghost-model",
          },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm-2" },
          { from: "llm-2", to: "notify" },
        ],
        entry: "trigger",
      },
      { input: "go", llm: selector, routing: fakeRouting(), cost: costOf() }
    );
    expect(run.status).toBe("failed");
    expect(run.error).toContain("ghost-model");
  });

  it("at the cap it stops, or tries once with the main model", async () => {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: { cap: 0.1, onCap: "main" },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "notify" },
      ],
      entry: "trigger",
    };

    const main = fakeLlm(async () => reply("main answer"), {
      defaultSelectionSnapshot: { provider: "main-provider", model: "main-model" },
    });
    const escalated = await executeWorkflow(document, {
      input: "go",
      llm: main.llm,
      cost: costOf((call) => ({ totalCost: call === 1 ? 0.25 : 0.05 })),
    });
    expect(escalated.status, JSON.stringify(escalated.state)).toBe("succeeded");
    expect(main.requests.map((request) => request.model)).toEqual([
      "deepseek-chat",
      "main-model",
    ]);
    expect(escalated.totalCost).toBeCloseTo(0.3);
    expect(escalated.costByBlock["llm-2"]?.calls).toBe(2);
    expect(escalated.state.results["llm-2"]?.model).toBe("main-model");

    const always = fakeLlm(async () => reply("too expensive"), {
      defaultSelectionSnapshot: { provider: "main-provider", model: "main-model" },
    });
    const stopped = await executeWorkflow(document, {
      input: "go",
      llm: always.llm,
      cost: costOf({ totalCost: 0.25 }),
    });
    expect(stopped.status).toBe("failed");
    expect(stopped.error).toContain("The block reached its cap of 0.1");
    expect(always.requests).toHaveLength(2);

    const runCap = await executeWorkflow(
      { ...document, capUsd: 0.2 },
      {
        input: "go",
        llm: main.llm,
        cost: costOf({ totalCost: 0.25 }),
      }
    );
    expect(runCap.status).toBe("failed");
    expect(runCap.error).toContain("The run reached its cap of 0.2");

    const agentDoc: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "agent-1",
          kind: "agent",
          agentId: "a1",
          prompt: "Work",
          model: "block-model",
          config: { cap: 0.1, onCap: "main" },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "agent-1" },
        { from: "agent-1", to: "notify" },
      ],
      entry: "trigger",
    };
    const agentMain = fakeLlm(async () => reply("agent main"), {
      defaultSelectionSnapshot: { provider: "main-provider", model: "main-model" },
    });
    const agentRun = await executeWorkflow(agentDoc, {
      input: "go",
      llm: agentMain.llm,
      cost: costOf((call) => ({ totalCost: call === 1 ? 0.25 : 0.05 })),
      resolveAgent: () => ({
        id: "a1",
        persona: "careful",
        provider: "agent-provider",
        model: "agent-main",
      }),
    });
    expect(agentRun.status, JSON.stringify(agentRun.state)).toBe("succeeded");
    expect(agentMain.requests.map((request) => request.model)).toEqual([
      "block-model",
      "agent-main",
    ]);
  });

  it("a document of before keeps its two models", async () => {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          cheapModel: "mini",
          fallbackModel: "alt",
          config: { schema: FORM, retries: 1, retrySeconds: 0 },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "notify" },
      ],
      entry: "trigger",
    };
    const { selector, calls } = fakeSelector({
      "deepseek/deepseek-chat": async () =>
        reply('{"size":"XL","confidence":0.5}'),
      "deepseek/mini": "throw",
      "deepseek/alt": async () => reply('{"size":"S","confidence":0.9}'),
    });
    const run = await executeWorkflow(document, {
      input: "go",
      llm: selector,
      routing: fakeRouting(),
      cost: costOf(),
    });
    expect(run.status, JSON.stringify(run.state)).toBe("succeeded");
    expect(calls).toEqual([
      { provider: "deepseek", model: "deepseek-chat" },
      { provider: "deepseek", model: "mini" },
      { provider: "deepseek", model: "alt" },
    ]);
    expect(run.state.results["llm-2"]?.model).toBe("alt");
    expect(run.state.results["llm-2"]?.data).toEqual({ size: "S", confidence: 0.9 });
  });

  it("uses the cheap model on its own provider when the block has no model of its own", async () => {
    const { selector, calls } = fakeSelector({
      "deepseek/deepseek-chat": async () =>
        reply('{"size":"XL","confidence":0.5}'),
      "cheap/mini": async () => reply('{"size":"M","confidence":0.8}'),
    });
    const run = await executeWorkflow(
      {
        nodes: [
          { id: "trigger", kind: "trigger" },
          {
            id: "llm-2",
            kind: "llm",
            prompt: "Classify",
            config: {
              schema: FORM,
              retries: 1,
              retrySeconds: 0,
              models: { cheap: "cheap/mini" },
            },
          },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm-2" },
          { from: "llm-2", to: "notify" },
        ],
        entry: "trigger",
      },
      {
        input: "go",
        llm: selector,
        routing: fakeRouting(),
        cost: costOf(),
      }
    );
    expect(run.status, JSON.stringify(run.state)).toBe("succeeded");
    expect(calls).toEqual([
      { provider: "deepseek", model: "deepseek-chat" },
      { provider: "cheap", model: "mini" },
    ]);
    expect(run.state.results["llm-2"]?.model).toBe("mini");
  });

  it("checks a reserve on the provider that replaces its own after replacement", async () => {
    const calls: Array<{ provider: string; model: string }> = [];
    const selector = {
      provider: "deepseek",
      modelName: "deepseek-chat",
      models(provider?: string): string[] {
        if (provider === "env") return [];
        if (provider === "stored") return ["alt"];
        if (provider === "deepseek") return ["deepseek-chat"];
        return [];
      },
      replacedSelection<T extends { provider?: string; model?: string }>(selection: T): T {
        if (selection.provider === "env") {
          return { ...selection, provider: "stored" };
        }
        return selection;
      },
      async clientFor(provider: string, model: string): Promise<LlmServiceLike> {
        const ref = this.replacedSelection({ provider, model });
        return {
          provider: ref.provider,
          modelName: ref.model,
          async stream(request: LlmRequest) {
            calls.push({ provider: ref.provider!, model: ref.model! });
            if (ref.provider === "deepseek") throw new Error("primary down");
            expect(request.model).toBe("alt");
            return reply('{"size":"L","confidence":0.9}');
          },
        } as unknown as LlmServiceLike;
      },
    };
    const run = await executeWorkflow(
      {
        nodes: [
          { id: "trigger", kind: "trigger" },
          {
            id: "llm-2",
            kind: "llm",
            prompt: "Classify",
            provider: "deepseek",
            model: "deepseek-chat",
            config: { schema: FORM, models: { fallbacks: ["env/alt"] } },
          },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm-2" },
          { from: "llm-2", to: "notify" },
        ],
        entry: "trigger",
      },
      {
        input: "go",
        llm: selector as unknown as WorkflowSelectorLike,
        routing: fakeRouting(),
        cost: costOf(),
      }
    );
    expect(run.status, JSON.stringify(run.state)).toBe("succeeded");
    expect(calls).toEqual([
      { provider: "deepseek", model: "deepseek-chat" },
      { provider: "stored", model: "alt" },
    ]);
  });

  it("carries the cap escalation and refused attempt across a pause in the retry wait", async () => {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm-2",
          kind: "llm",
          prompt: "Classify",
          provider: "deepseek",
          model: "deepseek-chat",
          config: {
            schema: FORM,
            cap: 0.1,
            onCap: "main",
            retries: 2,
            retrySeconds: 30,
            models: { cheap: "deepseek/mini" },
          },
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm-2" },
        { from: "llm-2", to: "notify" },
      ],
      entry: "trigger",
    };
    const { llm, requests } = fakeLlm(
      async (_request, call) =>
        reply(
          call < 3
            ? '{"size":"XL","confidence":0.5}'
            : '{"size":"M","confidence":0.8}'
        ),
      { defaultSelectionSnapshot: { provider: "main-provider", model: "main-model" } }
    );
    const cost = costOf((call) => ({
      totalCost: call === 1 ? 0.25 : 0.05,
    }));
    const first = await executeWorkflow(document, {
      input: "go",
      llm,
      cost,
      pauseAsked: () => requests.length >= 2,
    });
    expect(first.status, JSON.stringify(first.state)).toBe("paused");
    expect(requests.map((request) => request.model)).toEqual([
      "deepseek-chat",
      "main-model",
    ]);
    const resumed = await executeWorkflow(document, {
      input: "go",
      llm,
      cost,
      prior: first.state,
      pauseAsked: () => false,
    });
    expect(resumed.status, JSON.stringify(resumed.state)).toBe("succeeded");
    expect(requests.map((request) => request.model)).toEqual([
      "deepseek-chat",
      "main-model",
      "mini",
    ]);
    expect(resumed.totalCost).toBeCloseTo(0.35);
    expect(resumed.state.results["llm-2"]?.cost?.calls).toBe(3);
  });

  it("an agent prompt with last.<path> does not get the entered text appended again", async () => {
    const { llm } = fakeLlm(async () => reply('{"size":"M","confidence":0.8}'));
    const prompts: string[] = [];
    const run = await executeWorkflow(
      {
        nodes: [
          { id: "trigger", kind: "trigger" },
          {
            id: "llm-2",
            kind: "llm",
            prompt: "Classify",
            provider: "deepseek",
            model: "deepseek-chat",
            config: { schema: FORM },
          },
          { id: "agent-1", kind: "agent", agentId: "a1", prompt: "Size {{last.size}}" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "llm-2" },
          { from: "llm-2", to: "agent-1" },
          { from: "agent-1", to: "notify" },
        ],
        entry: "trigger",
      },
      {
        input: "go",
        llm,
        cost: costOf(),
        resolveAgent: () => ({
          id: "a1",
          persona: "careful",
          provider: "agent-provider",
          model: "agent-main",
        }),
        runAgent: async (request) => {
          prompts.push(request.prompt);
          return {
            output: "done",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            costs: [],
          };
        },
      }
    );
    expect(run.status, JSON.stringify(run.state)).toBe("succeeded");
    expect(prompts).toEqual(["Size M"]);
  });
});
