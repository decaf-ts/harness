import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import { WorkflowRunError } from "../../../../src/backend/core/workflow/errors";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { removeDir, tempDir } from "../../../unit/core/tools/support";
import { bootStudioWorkflowUnit, type StudioWorkflowUnit } from "./support";
import { bootWorkflowUnit } from "./fs-support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Mock } from "vitest";

function reply(text: string): LlmResponse {
  return {
    message: { id: "m", role: "assistant", content: text },
    usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    finishReason: "stop",
    logprobs: [],
  };
}

interface HeldBlock {
  resolve(text: string): void;
  reject(error: Error): void;
}

function heldLlm(): {
  llm: LlmServiceLike;
  started: string[];
  stream: Mock;
  release(id: string, text: string): void;
  fail(id: string, error: Error): void;
} {
  const started: string[] = [];
  const held = new Map<string, HeldBlock>();
  const stream = vi.fn(async (request: LlmRequest, onChunk: LlmChunkHandler) => {
    const last = request.messages[request.messages.length - 1];
    const id = String(last?.id ?? "").replace(/^user-/, "");
    started.push(id);
    return await new Promise<LlmResponse>((resolve, reject) => {
      const signal = request.signal;
      const onAbort = (): void => {
        const reason = signal?.reason;
        const text =
          reason instanceof Error
            ? reason.message
            : typeof reason === "string"
              ? reason
              : "aborted";
        reject(new Error(text));
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
      held.set(id, {
        resolve: (text: string) => {
          onChunk({ type: "text-delta", text });
          resolve(reply(text));
        },
        reject,
      });
    });
  });
  return {
    llm: {
      provider: "deepseek",
      modelName: "deepseek-chat",
      stream,
    } as unknown as LlmServiceLike,
    started,
    stream,
    release(id: string, text: string): void {
      const entry = held.get(id);
      if (!entry) throw new Error(`block "${id}" is not held`);
      held.delete(id);
      entry.resolve(text);
    },
    fail(id: string, error: Error): void {
      const entry = held.get(id);
      if (!entry) throw new Error(`block "${id}" is not held`);
      held.delete(id);
      entry.reject(error);
    },
  };
}

async function until(
  check: () => boolean | Promise<boolean>,
  limit = 400
): Promise<void> {
  for (let i = 0; i < limit && !(await check()); i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function llmBlock(
  id: string,
  extra: Record<string, unknown> = {}
): WorkflowDocument["nodes"][number] {
  return {
    id,
    kind: "llm",
    prompt: "Do it",
    provider: "deepseek",
    model: "deepseek-chat",
    ...extra,
  };
}

/** trigger -> parallel -> {a1, b1} -> {aNotify, bNotify}. */
function twoPathDocument(
  parallelConfig: Record<string, unknown> = {}
): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      {
        id: "p",
        kind: "parallel",
        ...(Object.keys(parallelConfig).length ? { config: parallelConfig } : {}),
      },
      llmBlock("a1"),
      llmBlock("b1"),
      { id: "aNotify", kind: "notify", message: "A {{last}}" },
      { id: "bNotify", kind: "notify", message: "B {{last}}" },
    ],
    edges: [
      { from: "trigger", to: "p" },
      { from: "p", to: "a1" },
      { from: "p", to: "b1" },
      { from: "a1", to: "aNotify" },
      { from: "b1", to: "bNotify" },
    ],
    entry: "trigger",
  };
}

/** trigger -> parallel -> {a1, b1} -> merge -> notify. */
function mergeDocument(
  parallelConfig: Record<string, unknown> = {}
): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      {
        id: "p",
        kind: "parallel",
        ...(Object.keys(parallelConfig).length ? { config: parallelConfig } : {}),
      },
      llmBlock("a1", { label: "Left" }),
      llmBlock("b1", { label: "Right" }),
      { id: "merge", kind: "merge" },
      { id: "notify", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "p" },
      { from: "p", to: "a1" },
      { from: "p", to: "b1" },
      { from: "a1", to: "merge" },
      { from: "b1", to: "merge" },
      { from: "merge", to: "notify" },
    ],
    entry: "trigger",
  };
}

/** trigger -> parallel -> {gateA -> afterA, gateB -> afterB}. */
function twoGateDocument(): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      { id: "p", kind: "parallel" },
      { id: "gateA", kind: "human", options: ["approve", "reject"] },
      { id: "gateB", kind: "human", options: ["approve", "reject"] },
      { id: "afterA", kind: "notify", message: "A {{last}}" },
      { id: "afterB", kind: "notify", message: "B {{last}}" },
    ],
    edges: [
      { from: "trigger", to: "p" },
      { from: "p", to: "gateA" },
      { from: "p", to: "gateB" },
      { from: "gateA", to: "afterA" },
      { from: "gateB", to: "afterB" },
    ],
    entry: "trigger",
  };
}

describe("parallel paths of a workflow", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-parallel");
  });

  afterEach(async () => {
    vi.useRealTimers();
    await unit.dispose();
  });

  it("the paths of a parallel run together", async () => {
    const created = await unit.workflows.create({
      name: "Parallel flow",
      document: twoPathDocument(),
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("a1") && model.started.includes("b1"));
    expect(model.started).toEqual(expect.arrayContaining(["a1", "b1"]));
    model.release("a1", "left");
    model.release("b1", "right");
    const run = await unit.workflows.waitForRun(started.id);
    expect(run.status).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "aNotify")?.output).toBe(
      "A left"
    );
    expect(run.results.find((entry) => entry.nodeId === "bNotify")?.output).toBe(
      "B right"
    );

    const limited = await unit.workflows.create({
      name: "One at a time",
      document: twoPathDocument({ atOnce: 1 }),
    });
    const second = heldLlm();
    const oneAtOnce = await unit.workflows.run(
      limited.id,
      { input: "go", wait: false },
      { llm: second.llm }
    );
    await until(() => second.started.length >= 1);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(second.started).toEqual(["a1"]);
    second.release("a1", "left");
    await until(() => second.started.includes("b1"));
    second.release("b1", "right");
    const limitedRun = await unit.workflows.waitForRun(oneAtOnce.id);
    expect(limitedRun.status).toBe("succeeded");
  });

  it("outside a parallel the order is the one of the document", async () => {
    const created = await unit.workflows.create({
      name: "Chain flow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          llmBlock("one"),
          llmBlock("two"),
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "one" },
          { from: "one", to: "two" },
          { from: "two", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.length >= 1);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(model.started).toEqual(["one"]);
    model.release("one", "first");
    await until(() => model.started.includes("two"));
    model.release("two", "second");
    const run = await unit.workflows.waitForRun(started.id);
    expect(run.status).toBe("succeeded");
    expect(run.output).toBe("second");
  });

  it("each block receives what is connected to it, and a merge waits for all", async () => {
    const branched = await unit.workflows.create({
      name: "Branch passes what entered",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "first", kind: "command", message: "alpha" },
          { id: "branch", kind: "branch", condition: 'last == "alpha"' },
          { id: "yes", kind: "notify", message: "T:{{last}}" },
          { id: "no", kind: "notify", message: "F:{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "first" },
          { from: "first", to: "branch" },
          { from: "branch", to: "yes", branch: "true" },
          { from: "branch", to: "no", branch: "false" },
        ],
        entry: "trigger",
      },
    });
    const branchRun = await unit.workflows.run(branched.id, { input: "go" });
    expect(branchRun.status).toBe("succeeded");
    expect(branchRun.results.find((entry) => entry.nodeId === "branch")?.output).toBe(
      "true"
    );
    expect(branchRun.results.find((entry) => entry.nodeId === "yes")?.output).toBe(
      "T:alpha"
    );
    expect(branchRun.results.find((entry) => entry.nodeId === "no")?.status).toBe(
      "skipped"
    );

    const merged = await unit.workflows.create({
      name: "Merge flow",
      document: mergeDocument(),
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      merged.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("a1") && model.started.includes("b1"));
    model.release("a1", "left");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await unit.workflows.getRun(started.id)).status).toBe("running");
    model.release("b1", "right");
    const run = await unit.workflows.waitForRun(started.id);
    expect(run.status).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "merge")?.output).toBe(
      "## Left\nleft\n\n## Right\nright"
    );
    expect(run.results.find((entry) => entry.nodeId === "notify")?.output).toBe(
      "## Left\nleft\n\n## Right\nright"
    );
  });

  it("a gate in one path does not stop the others, and is answered while they work", async () => {
    const created = await unit.workflows.create({
      name: "Gate in a path",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "p", kind: "parallel" },
          { id: "gate", kind: "human", options: ["approve", "reject"] },
          llmBlock("b1"),
          { id: "afterGate", kind: "notify", message: "after {{last}}" },
          { id: "afterB", kind: "notify", message: "B {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "p" },
          { from: "p", to: "gate" },
          { from: "p", to: "b1" },
          { from: "gate", to: "afterGate" },
          { from: "b1", to: "afterB" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(async () => {
      const view = await unit.workflows.getRun(started.id);
      return (
        view.status === "running" &&
        view.pendingNodeIds?.length === 1 &&
        view.pendingNodeIds[0] === "gate"
      );
    });
    await until(() => model.started.includes("b1"));
    const view = await unit.workflows.getRun(started.id);
    expect(view.status).toBe("running");
    expect(view.pendingNodeIds).toEqual(["gate"]);
    expect(view.pendingNodeId).toBe("gate");

    const answered = await unit.workflows.resume(started.id, {
      decision: "approve",
      nodeId: "gate",
    });
    expect(answered.status).toBe("running");
    await until(async () =>
      (await unit.workflows.listRunEvents(started.id)).some(
        (event) =>
          event.type === "workflow/block-end" &&
          event.blockId === "afterGate" &&
          event.status === "succeeded"
      )
    );
    expect((await unit.workflows.getRun(started.id)).status).toBe("running");
    model.release("b1", "b-out");
    const run = await unit.workflows.waitForRun(started.id);
    expect(run.status).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "afterGate")?.output).toBe(
      "after go"
    );
    expect(run.results.find((entry) => entry.nodeId === "afterB")?.output).toBe(
      "B b-out"
    );
  });

  it("two gates have each their answer, also after a restart", async () => {
    const root = await tempDir("harness-workflow-gates-");
    const alias = `harness-workflow-gates-${randomUUID()}`;
    let fsUnit = await bootWorkflowUnit({ adapter: "fs", root, alias });
    try {
      const created = await fsUnit.workflows.create({
        name: "Two gates",
        document: twoGateDocument(),
      });
      const started = await fsUnit.workflows.run(created.id, { input: "go" });
      expect(started.status).toBe("awaiting_human");
      expect(started.pendingNodeIds).toEqual(["gateA", "gateB"]);
      expect(started.pendingNodeId).toBe("gateA");

      const wrong = await fsUnit.workflows
        .resume(started.id, { decision: "approve", nodeId: "nope" })
        .then(
          () => undefined,
          (caught: unknown) => caught
        );
      expect(wrong).toBeInstanceOf(WorkflowRunError);
      expect((wrong as WorkflowRunError).code).toBe(409);
      expect((wrong as WorkflowRunError).message).toContain(
        "This gate is not waiting"
      );

      const first = await fsUnit.workflows.resume(started.id, {
        decision: "approve",
        nodeId: "gateA",
      });
      expect(first.status).toBe("awaiting_human");
      expect(first.pendingNodeIds).toEqual(["gateB"]);
      expect(first.pendingNodeId).toBe("gateB");
      expect(first.results.find((entry) => entry.nodeId === "afterA")?.output).toBe(
        "A go"
      );
      expect(first.results.find((entry) => entry.nodeId === "afterB")).toBeUndefined();

      const again = await fsUnit.workflows
        .resume(started.id, { decision: "approve", nodeId: "gateA" })
        .then(
          () => undefined,
          (caught: unknown) => caught
        );
      expect(again).toBeInstanceOf(WorkflowRunError);
      expect((again as WorkflowRunError).code).toBe(409);
      expect((again as WorkflowRunError).message).toContain(
        "This gate is not waiting"
      );

      await fsUnit.dispose();
      fsUnit = await bootWorkflowUnit({ adapter: "fs", root, alias });
      const done = await fsUnit.workflows.resume(started.id, {
        decision: "approve",
        nodeId: "gateB",
      });
      expect(done.status).toBe("succeeded");
      expect(done.results.find((entry) => entry.nodeId === "gateA")?.status).toBe(
        "succeeded"
      );
      expect(done.results.find((entry) => entry.nodeId === "gateB")?.status).toBe(
        "succeeded"
      );
      expect(done.results.find((entry) => entry.nodeId === "afterB")?.output).toBe(
        "B go"
      );
    } finally {
      await fsUnit.dispose();
      await removeDir(root);
    }
  });

  it("two gates opening at once are both in the stored running state", async () => {
    const created = await unit.workflows.create({
      name: "Two gates at once",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "p", kind: "parallel" },
          { id: "gateA", kind: "human", options: ["approve", "reject"] },
          { id: "gateB", kind: "human", options: ["approve", "reject"] },
          llmBlock("c1"),
          { id: "afterA", kind: "notify", message: "A {{last}}" },
          { id: "afterB", kind: "notify", message: "B {{last}}" },
          { id: "afterC", kind: "notify", message: "C {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "p" },
          { from: "p", to: "gateA" },
          { from: "p", to: "gateB" },
          { from: "p", to: "c1" },
          { from: "gateA", to: "afterA" },
          { from: "gateB", to: "afterB" },
          { from: "c1", to: "afterC" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("c1"));
    await until(async () => {
      const view = await unit.workflows.getRun(started.id);
      return view.pendingNodeIds?.length === 2;
    });
    const view = await unit.workflows.getRun(started.id);
    expect(view.status).toBe("running");
    expect(view.pendingNodeIds).toEqual(["gateA", "gateB"]);
    expect(view.pendingNodeId).toBe("gateA");

    await unit.workflows.resume(started.id, {
      decision: "approve",
      nodeId: "gateA",
    });
    await unit.workflows.resume(started.id, {
      decision: "approve",
      nodeId: "gateB",
    });
    model.release("c1", "c-out");
    const done = await unit.workflows.waitForRun(started.id);
    expect(done.status).toBe("succeeded");
  });

  it("a pause asked while only gates wait ends paused", async () => {
    const created = await unit.workflows.create({
      name: "Pause at a gate in a path",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "p", kind: "parallel" },
          { id: "gateA", kind: "human", options: ["approve", "reject"] },
          llmBlock("c1"),
          { id: "afterA", kind: "notify", message: "A {{last}}" },
          { id: "afterC", kind: "notify", message: "C {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "p" },
          { from: "p", to: "gateA" },
          { from: "p", to: "c1" },
          { from: "gateA", to: "afterA" },
          { from: "c1", to: "afterC" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("c1"));
    await until(async () => {
      const view = await unit.workflows.getRun(started.id);
      return view.pendingNodeIds?.includes("gateA") === true;
    });
    const pausing = await unit.workflows.pauseRun(started.id);
    expect(pausing.pausing).toBe(true);
    model.release("c1", "c-out");
    const paused = await unit.workflows.waitForRun(started.id);
    expect(paused.status).toBe("paused");
    expect(paused.pendingNodeIds).toEqual(["gateA"]);
    const cancelled = await unit.workflows.cancelRun(started.id);
    expect(cancelled.status).toBe("cancelled");
  });

  it("a refused gate answered while it runs returns the blocked run", async () => {
    const created = await unit.workflows.create({
      name: "Refused gate in a path",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "p", kind: "parallel" },
          { id: "gateA", kind: "human", options: ["approve", "reject"] },
          llmBlock("c1"),
          { id: "afterA", kind: "notify", message: "A {{last}}" },
          { id: "afterC", kind: "notify", message: "C {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "p" },
          { from: "p", to: "gateA" },
          { from: "p", to: "c1" },
          { from: "gateA", to: "afterA" },
          { from: "c1", to: "afterC" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("c1"));
    await until(async () => {
      const view = await unit.workflows.getRun(started.id);
      return view.pendingNodeIds?.includes("gateA") === true;
    });
    const answered = await unit.workflows.resume(started.id, {
      decision: "reject",
      nodeId: "gateA",
    });
    expect(answered.status).toBe("blocked");
    expect(answered.error).toContain('Human gate "gateA" was not approved');
    const run = await unit.workflows.getRun(started.id);
    expect(run.status).toBe("blocked");
    expect(run.results.find((entry) => entry.nodeId === "gateA")?.status).toBe(
      "blocked"
    );
    expect(run.results.find((entry) => entry.nodeId === "afterA")).toBeUndefined();
    expect(run.results.find((entry) => entry.nodeId === "afterC")).toBeUndefined();
  });

  it("a failure in one path stops the others and says which", async () => {
    const created = await unit.workflows.create({
      name: "Failure flow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "p", kind: "parallel" },
          llmBlock("a1", { label: "A" }),
          llmBlock("b1", { config: { retries: 2, retrySeconds: 0 } }),
          { id: "aNotify", kind: "notify", message: "A {{last}}" },
          { id: "bFallback", kind: "notify", message: "fallback {{last}}" },
          { id: "bNotify", kind: "notify", message: "B {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "p" },
          { from: "p", to: "a1" },
          { from: "p", to: "b1" },
          { from: "a1", to: "aNotify" },
          { from: "b1", to: "bFallback", branch: "failed" },
          { from: "b1", to: "bNotify" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("a1") && model.started.includes("b1"));
    model.fail("a1", new Error("boom A"));
    const run = await unit.workflows.waitForRun(started.id);
    expect(run.status).toBe("failed");
    expect(run.error).toContain("boom A");
    const failed = run.results.find((entry) => entry.nodeId === "a1");
    expect(failed).toMatchObject({ status: "failed", attempts: 1 });
    expect(failed?.routed).toBeUndefined();
    const stopped = run.results.find((entry) => entry.nodeId === "b1");
    expect(stopped?.status).toBe("failed");
    expect(stopped?.error).toBe('Stopped: "A" failed');
    expect(run.results.find((entry) => entry.nodeId === "aNotify")).toBeUndefined();
    expect(run.results.find((entry) => entry.nodeId === "bFallback")).toBeUndefined();
    expect(run.results.find((entry) => entry.nodeId === "bNotify")).toBeUndefined();
    expect(stopped?.attempts).toBe(1);
    expect(model.started.filter((id) => id === "a1")).toHaveLength(1);
  });

  it("a failure with a route leaves the others alone", async () => {
    const created = await unit.workflows.create({
      name: "Routed failure flow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "p", kind: "parallel" },
          llmBlock("a1", { label: "A" }),
          llmBlock("b1"),
          { id: "aOk", kind: "notify", message: "ok {{last}}" },
          { id: "aFallback", kind: "notify", message: "fallback {{last}}" },
          { id: "bNotify", kind: "notify", message: "B {{last}}" },
        ],
        edges: [
          { from: "trigger", to: "p" },
          { from: "p", to: "a1" },
          { from: "p", to: "b1" },
          { from: "a1", to: "aOk" },
          { from: "a1", to: "aFallback", branch: "failed" },
          { from: "b1", to: "bNotify" },
        ],
        entry: "trigger",
      },
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("a1") && model.started.includes("b1"));
    model.fail("a1", new Error("recoverable"));
    await until(() => model.started.includes("b1"));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await unit.workflows.getRun(started.id)).status).toBe("running");
    model.release("b1", "b-out");
    const run = await unit.workflows.waitForRun(started.id);
    expect(run.status).toBe("succeeded");
    expect(run.results.find((entry) => entry.nodeId === "a1")).toMatchObject({
      status: "failed",
      routed: true,
    });
    expect(
      run.results.find((entry) => entry.nodeId === "aFallback")?.output
    ).toContain("recoverable");
    expect(run.results.find((entry) => entry.nodeId === "aOk")?.status).toBe(
      "skipped"
    );
    expect(run.results.find((entry) => entry.nodeId === "bNotify")?.output).toBe(
      "B b-out"
    );
  });

  it("a pause lets every path end its block", async () => {
    const created = await unit.workflows.create({
      name: "Pause parallel flow",
      document: twoPathDocument(),
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("a1") && model.started.includes("b1"));
    const pausing = await unit.workflows.pauseRun(started.id);
    expect(pausing.pausing).toBe(true);
    model.release("a1", "left");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await unit.workflows.getRun(started.id)).status).toBe("running");
    model.release("b1", "right");
    const paused = await unit.workflows.waitForRun(started.id);
    expect(paused.status).toBe("paused");
    expect(paused.results.find((entry) => entry.nodeId === "a1")?.status).toBe(
      "succeeded"
    );
    expect(paused.results.find((entry) => entry.nodeId === "b1")?.status).toBe(
      "succeeded"
    );
    expect(paused.results.find((entry) => entry.nodeId === "aNotify")).toBeUndefined();
    expect(paused.results.find((entry) => entry.nodeId === "bNotify")).toBeUndefined();

    const resumed = await unit.workflows.resume(
      started.id,
      {},
      { llm: model.llm }
    );
    expect(resumed.status).toBe("succeeded");
    expect(resumed.results.find((entry) => entry.nodeId === "aNotify")?.output).toBe(
      "A left"
    );
    expect(resumed.results.find((entry) => entry.nodeId === "bNotify")?.output).toBe(
      "B right"
    );
  });

  it("a cancel ends all", async () => {
    const created = await unit.workflows.create({
      name: "Cancel parallel flow",
      document: twoPathDocument(),
    });
    const model = heldLlm();
    const started = await unit.workflows.run(
      created.id,
      { input: "go", wait: false },
      { llm: model.llm }
    );
    await until(() => model.started.includes("a1") && model.started.includes("b1"));
    const cancelled = await unit.workflows.cancelRun(started.id);
    expect(cancelled.cancelled).toBe(true);
    const run = await unit.workflows.getRun(started.id);
    expect(run.status).toBe("cancelled");
    expect(run.results.find((entry) => entry.nodeId === "a1")).toMatchObject({
      status: "failed",
      error: "Workflow cancelled",
    });
    expect(run.results.find((entry) => entry.nodeId === "b1")).toMatchObject({
      status: "failed",
      error: "Workflow cancelled",
    });
  });
});
