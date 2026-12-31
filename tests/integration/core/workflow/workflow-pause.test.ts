import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { ModelService } from "@decaf-ts/core";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/LlmService";
import { WorkflowRunError } from "../../../../src/backend/core/workflow/errors";
import type {
  WorkflowCostRowLike,
  WorkflowCostSink,
} from "../../../../src/backend/core/workflow/executor";
import { WorkflowRun } from "../../../../src/backend/core/workflow/models";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { removeDir, tempDir } from "../../../unit/core/tools/support";
import { bootStudioWorkflowUnit, type StudioWorkflowUnit } from "./support";
import { bootWorkflowUnit } from "./fs-support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function pausableDocument(config: Record<string, unknown> = {}): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      {
        id: "llm",
        kind: "llm",
        prompt: "Do the work",
        provider: "deepseek",
        model: "deepseek-chat",
        ...(Object.keys(config).length ? { config } : {}),
      },
      { id: "notify", kind: "notify", message: "done: {{last}}" },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "notify" },
    ],
    entry: "trigger",
  };
}

function reply(text: string): LlmResponse {
  return {
    message: { id: "m", role: "assistant", content: text },
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    finishReason: "stop",
    logprobs: [],
  };
}

function slowLlm(fail = false): {
  llm: LlmServiceLike;
  release: () => void;
  calls: () => number;
} {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const stream = vi.fn(async (_request: LlmRequest, onChunk: any) => {
    calls += 1;
    await gate;
    if (fail) throw new Error("boom");
    onChunk({ type: "text-delta", text: "llm-output" });
    return reply("llm-output");
  });
  return {
    llm: { provider: "deepseek", modelName: "deepseek-chat", stream } as LlmServiceLike,
    release: () => release(),
    calls: () => calls,
  };
}

function scriptedLlm(outputs: string[]): {
  llm: LlmServiceLike;
  calls: () => number;
} {
  let calls = 0;
  const stream = vi.fn(async (_request: LlmRequest, onChunk: any) => {
    const text = outputs[Math.min(calls, outputs.length - 1)];
    calls += 1;
    onChunk({ type: "text-delta", text });
    return reply(text);
  });
  return {
    llm: { provider: "deepseek", modelName: "deepseek-chat", stream } as LlmServiceLike,
    calls: () => calls,
  };
}

function pricedCost(): WorkflowCostSink {
  return {
    record: (): WorkflowCostRowLike => ({
      totalCost: 0.25,
      inputCost: 0.1,
      outputCost: 0.15,
      currency: "USD",
      inputTokens: 10,
      outputTokens: 5,
      priceKnown: true,
    }),
  };
}

async function until(check: () => boolean | Promise<boolean>, limit = 400): Promise<void> {
  for (let i = 0; i < limit && !(await check()); i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("pausing a workflow run", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-pause");
  });

  afterEach(async () => {
    vi.useRealTimers();
    await unit.dispose();
  });

  async function pausedRun(
    service: StudioWorkflowUnit["workflows"],
    config: Record<string, unknown> = {}
  ) {
    const created = await service.create({
      name: "Pause flow",
      document: pausableDocument(config),
    });
    const slow = slowLlm();
    const started = await service.run(
      created.id,
      { input: "go", wait: false },
      { llm: slow.llm }
    );
    await until(() => slow.calls() >= 1);
    const pausing = await service.pauseRun(started.id);
    expect(pausing.pausing).toBe(true);
    expect(pausing.status).toBe("running");
    slow.release();
    const paused = await service.waitForRun(started.id);
    return { started, paused, slow };
  }

  it("stops before the next block and goes on", async () => {
    const root = await tempDir("harness-workflow-pause-");
    const alias = `harness-workflow-pause-${randomUUID()}`;
    let fsUnit = await bootWorkflowUnit({ adapter: "fs", root, alias });
    try {
      const created = await fsUnit.workflows.create({
        name: "Pause flow",
        document: pausableDocument(),
      });
      const slow = slowLlm();
      const started = await fsUnit.workflows.run(
        created.id,
        { input: "go", wait: false },
        { llm: slow.llm }
      );
      await until(() => slow.calls() >= 1);
      const pausing = await fsUnit.workflows.pauseRun(started.id);
      expect(pausing.pausing).toBe(true);
      expect(pausing.status).toBe("running");
      slow.release();
      const paused = await fsUnit.workflows.waitForRun(started.id);
      expect(paused.status).toBe("paused");
      expect(paused.results.find((entry) => entry.nodeId === "llm")?.status).toBe("succeeded");
      expect(paused.results.find((entry) => entry.nodeId === "notify")).toBeUndefined();
      const row = await ModelService.forModel<WorkflowRun>(WorkflowRun).read(started.id);
      expect(row.status).toBe("paused");
      expect(row.owner).toBeUndefined();
      const events = await fsUnit.workflows.listRunEvents(started.id);
      const ends = events.filter((event) => event.type === "workflow/run-end");
      expect(ends).toHaveLength(1);
      expect(ends[0].status).toBe("paused");
      expect(slow.calls()).toBe(1);

      await fsUnit.dispose();
      fsUnit = await bootWorkflowUnit({ adapter: "fs", root, alias });
      const resumed = await fsUnit.workflows.resume(
        started.id,
        {},
        { llm: slow.llm }
      );
      expect(resumed.status).toBe("succeeded");
      expect(resumed.output).toBe("done: llm-output");
      expect(slow.calls()).toBe(1);
      const after = await fsUnit.workflows.listRunEvents(started.id);
      expect(after.filter((event) => event.type === "workflow/run-start")).toHaveLength(2);
    } finally {
      await fsUnit.dispose();
      await removeDir(root);
    }
  });

  it("two that go on at once: one wins", async () => {
    const created = await unit.workflows.create({
      name: "Pause flow",
      document: pausableDocument(),
    });
    const slow = slowLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: slow.llm }
    );
    await until(() => slow.calls() >= 1);
    await unit.workflows.pauseRun(started.id);
    slow.release();
    const paused = await unit.workflows.waitForRun(started.id);
    expect(paused.status).toBe("paused");

    const settled = await Promise.allSettled([
      unit.workflows.resume(started.id, {}, { llm: slow.llm }),
      unit.workflows.resume(started.id, {}, { llm: slow.llm }),
    ]);
    const fulfilled = settled.filter(
      (entry): entry is PromiseFulfilledResult<any> => entry.status === "fulfilled"
    );
    const rejected = settled.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(WorkflowRunError);
    expect((rejected[0].reason as WorkflowRunError).code).toBe(409);
    expect(fulfilled[0].value.status).toBe("succeeded");
    expect(slow.calls()).toBe(1);
  });

  it("a pause in the wait of a try", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const created = await unit.workflows.create({
      name: "Retry pause",
      document: pausableDocument({ retries: 2, retrySeconds: 30 }),
    });
    const slow = slowLlm(true);
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: slow.llm }
    );
    for (let i = 0; i < 200 && slow.calls() < 1; i++) {
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(slow.calls()).toBe(1);
    slow.release();
    await vi.advanceTimersByTimeAsync(1);
    const pausing = await unit.workflows.pauseRun(started.id);
    expect(pausing.pausing).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    const paused = await unit.workflows.waitForRun(started.id);
    expect(paused.status).toBe("paused");
    expect(slow.calls()).toBe(1);
    const pending = paused.results.find((entry) => entry.nodeId === "llm");
    expect(pending).toMatchObject({ status: "pending", attempts: 1 });
    const events = await unit.workflows.listRunEvents(started.id);
    const ended = events.filter(
      (event) => event.type === "workflow/block-end" && event.blockId === "llm"
    );
    expect(ended).toHaveLength(1);
    expect(ended[0].status).toBe("pending");
  });

  async function pauseInRetryWait(
    config: Record<string, unknown>,
    outputs: string[]
  ) {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const created = await unit.workflows.create({
      name: "Retry pause cost",
      document: pausableDocument({
        retries: 1,
        retrySeconds: 30,
        exit: 'last == "ok"',
        ...config,
      }),
    });
    const scripted = scriptedLlm(outputs);
    const cost = pricedCost();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: scripted.llm, cost }
    );
    for (let i = 0; i < 200 && scripted.calls() < 1; i++) {
      await vi.advanceTimersByTimeAsync(1);
    }
    expect(scripted.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await unit.workflows.pauseRun(started.id)).pausing).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    const paused = await unit.workflows.waitForRun(started.id);
    return { started, paused, scripted, cost };
  }

  it("a pause in the wait keeps the spend and the tries when it goes on", async () => {
    const { started, paused, scripted, cost } = await pauseInRetryWait(
      {},
      ["no", "ok"]
    );
    expect(paused.status).toBe("paused");
    expect(paused.totalCost).toBeCloseTo(0.25);
    expect(paused.totalTokens).toBe(15);
    expect(paused.results.find((entry) => entry.nodeId === "llm")).toMatchObject({
      status: "pending",
      attempts: 1,
      cost: { calls: 1, inputTokens: 10, outputTokens: 5 },
    });

    const resumed = await unit.workflows.resume(
      started.id,
      {},
      { llm: scripted.llm, cost }
    );
    expect(resumed.status).toBe("succeeded");
    expect(resumed.output).toBe("done: ok");
    expect(scripted.calls()).toBe(2);
    expect(resumed.totalTokens).toBe(30);
    expect(resumed.totalCost).toBeCloseTo(0.5);
    expect(resumed.costByBlock.llm).toMatchObject({
      calls: 2,
      inputTokens: 20,
      outputTokens: 10,
    });
    expect(resumed.results.find((entry) => entry.nodeId === "llm")).toMatchObject({
      status: "succeeded",
      attempts: 2,
      cost: { calls: 2, totalCost: 0.5 },
    });
  });

  it("the cap still counts the try spent before a pause", async () => {
    const { started, scripted, cost } = await pauseInRetryWait(
      { cap: 0.4 },
      ["no", "ok"]
    );
    const resumed = await unit.workflows.resume(
      started.id,
      {},
      { llm: scripted.llm, cost }
    );
    expect(resumed.status).toBe("failed");
    expect(resumed.error).toContain("The block reached its cap of 0.4");
    expect(scripted.calls()).toBe(2);
    expect(resumed.totalTokens).toBe(30);
    expect(resumed.totalCost).toBeCloseTo(0.5);
    expect(resumed.results.find((entry) => entry.nodeId === "llm")).toMatchObject({
      status: "failed",
      attempts: 2,
      cost: { calls: 2, totalCost: 0.5 },
    });
  });

  it("a pause in the window after the run ended is refused", async () => {
    const created = await unit.workflows.create({
      name: "Ended first",
      document: pausableDocument(),
    });
    const slow = slowLlm();
    let pending: Promise<unknown> | undefined;
    const stop = unit.workflows.onRunState((view) => {
      if (view.status === "succeeded" && !pending) {
        pending = unit.workflows.pauseRun(view.id);
      }
    });
    try {
      const started = await unit.workflows.run(
        created.id,
        { input: "go", wait: false },
        { llm: slow.llm }
      );
      await until(() => slow.calls() >= 1);
      slow.release();
      const ended = await unit.workflows.waitForRun(started.id);
      expect(ended.status).toBe("succeeded");
      expect(pending).toBeDefined();
      const error = await pending!.then(
        () => undefined,
        (caught: unknown) => caught
      );
      expect(error).toBeInstanceOf(WorkflowRunError);
      expect((error as WorkflowRunError).code).toBe(409);
      expect((error as WorkflowRunError).message).toContain("This run is not going");
    } finally {
      stop();
    }
  });

  it("a paused run can be cancelled", async () => {
    const { started } = await pausedRun(unit.workflows);
    const cancelled = await unit.workflows.cancelRun(started.id);
    expect(cancelled.cancelled).toBe(true);
    expect(cancelled.status).toBe("cancelled");
    expect((await unit.workflows.getRun(started.id)).status).toBe("cancelled");
    const events = await unit.workflows.listRunEvents(started.id);
    expect(events.some((event) => event.type === "workflow/run-end" && event.status === "cancelled")).toBe(true);
    const error = await unit.workflows.resume(started.id, {}).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(WorkflowRunError);
    expect((error as WorkflowRunError).code).toBe(409);
  });

  it("a run that ended meanwhile is just ended", async () => {
    const created = await unit.workflows.create({
      name: "Ends meanwhile",
      document: pausableDocument(),
    });
    const slow = slowLlm(true);
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: slow.llm }
    );
    await until(() => slow.calls() >= 1);
    await unit.workflows.pauseRun(started.id);
    slow.release();
    const ended = await unit.workflows.waitForRun(started.id);
    expect(ended.status).toBe("failed");
    const error = await unit.workflows.pauseRun(started.id).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(WorkflowRunError);
    expect((error as WorkflowRunError).code).toBe(409);
    expect((error as WorkflowRunError).message).toContain("This run is not going");
  });
});
