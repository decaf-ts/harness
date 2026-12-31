import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import type {
  WorkflowRunCause,
  WorkflowRunStatus,
  WorkflowRunView,
} from "../../../../src/backend/core/workflow/types";
import { bootTaskUnit, type TaskUnit } from "./support";

function runView(
  overrides: Partial<WorkflowRunView> & { id: string; workflowId: string }
): WorkflowRunView {
  return {
    workflowRevision: 0,
    status: "running",
    input: "",
    results: [],
    costByBlock: {},
    totalCost: 0,
    totalTokens: 0,
    currency: "USD",
    startedAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

class FakeWorkflows {
  runs = new Map<string, WorkflowRunView>();
  taskIds = new Map<string, string | undefined>();
  active = new Set<string>();
  listeners = new Set<(view: WorkflowRunView, taskId?: string) => void>();
  calls: Array<{
    kind: "run" | "cancel";
    workflowId?: string;
    runId?: string;
    request?: Record<string, any>;
    cause?: WorkflowRunCause;
    reason?: string;
  }> = [];
  counter = 0;
  publishedRevision: number | undefined = undefined;
  emitDuringRun:
    | ((view: WorkflowRunView, taskId?: string) => void)
    | undefined;

  async get(workflowId: string) {
    return {
      id: workflowId,
      name: workflowId,
      publishedRevision: this.publishedRevision,
    };
  }

  async run(
    workflowId: string,
    request: Record<string, any> = {},
    overrides: { approve?: () => Promise<unknown>; cause?: WorkflowRunCause } = {}
  ) {
    if (overrides.approve) await overrides.approve();
    const runId = `wf-run-${++this.counter}`;
    const view = runView({
      id: runId,
      workflowId,
      input: typeof request.input === "string" ? request.input : "",
    });
    const taskId =
      typeof request.variables?.taskId === "string"
        ? request.variables.taskId
        : undefined;
    this.runs.set(runId, view);
    this.taskIds.set(runId, taskId);
    this.active.add(runId);
    this.calls.push({
      kind: "run",
      workflowId,
      runId,
      request,
      ...(overrides.cause ? { cause: overrides.cause } : {}),
    });
    const hook = this.emitDuringRun;
    if (hook) {
      this.emitDuringRun = undefined;
      hook(view, taskId);
    }
    return view;
  }

  async cancelRun(runId: string, reason?: string) {
    this.calls.push({ kind: "cancel", runId, reason });
    const current = this.runs.get(runId);
    const wasActive = this.active.delete(runId);
    if (current) {
      this.runs.set(runId, {
        ...current,
        status: "cancelled",
        updatedAt: Date.now(),
      });
    }
    return {
      runId,
      cancelled: wasActive || current?.status === "cancelled",
      status: "cancelled" as const,
    };
  }

  async getRun(runId: string) {
    const view = this.runs.get(runId);
    if (!view) throw new Error(`No run ${runId}`);
    return view;
  }

  isActive(runId: string): boolean {
    return this.active.has(runId);
  }

  onRunState(listener: (view: WorkflowRunView, taskId?: string) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  finish(
    runId: string,
    patch: Partial<WorkflowRunView> & { status: WorkflowRunStatus }
  ): WorkflowRunView {
    const current = this.runs.get(runId);
    if (!current) throw new Error(`No run ${runId}`);
    const next: WorkflowRunView = {
      ...current,
      ...patch,
      updatedAt: Date.now(),
      ...(patch.status === "succeeded" ||
      patch.status === "failed" ||
      patch.status === "blocked" ||
      patch.status === "cancelled"
        ? { finishedAt: Date.now() }
        : {}),
    };
    this.runs.set(runId, next);
    if (
      next.status === "succeeded" ||
      next.status === "failed" ||
      next.status === "blocked" ||
      next.status === "cancelled"
    ) {
      this.active.delete(runId);
    }
    for (const listener of [...this.listeners]) {
      listener(next, this.taskIds.get(runId));
    }
    return next;
  }

  lastRun(): WorkflowRunView {
    return this.runs.get(`wf-run-${this.counter}`)!;
  }
}

class FakeRuns {
  counter = 0;
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  cancels: string[] = [];

  async start(request: Record<string, any>) {
    const runId = `agentic-${++this.counter}`;
    const view = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 1,
        maxChildren: 6,
        maxSteps: 4,
        maxTokens: 1000,
        maxOutputTokensPerCall: 1000,
      },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      turn: 1,
    } as AgenticRunView;
    this.views.set(runId, view);
    return view;
  }

  async cancel(runId: string) {
    this.cancels.push(runId);
    const current = this.views.get(runId);
    return { runId, cancelled: Boolean(current) };
  }

  async get(runId: string) {
    return this.views.get(runId);
  }

  onRunEnd(listener: (view: AgenticRunView) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

async function until(check: () => Promise<boolean> | boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("a task given to a workflow", () => {
  let unit: TaskUnit;
  let flow: TaskFlowService;
  let workflows: FakeWorkflows;
  let runs: FakeRuns;
  let stop: () => void;

  function bootFlow(overrides: { workflows?: FakeWorkflows } = {}): () => void {
    const instance = new TaskFlowService();
    return instance.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        runtimeForRun: async () => ({ approvalMode: undefined }),
        getStored: async () => ({ name: "Worker" }),
        list: async () => [],
      } as any,
      sessions: {
        isClosing: () => false,
        isTurnRunning: () => false,
        cancelRunningTurns: vi.fn(),
      } as any,
      workflows: (overrides.workflows ?? workflows) as any,
    });
  }

  async function workflowTask(title = "Workflow task"): Promise<TaskView> {
    const task = await unit.tasks.create({ title, status: "todo" });
    await unit.tasks.setRoute(task.id, { workflowId: "wf-1" });
    return unit.tasks.get(task.id);
  }

  async function startTask(task: TaskView): Promise<TaskView> {
    return flow.startWorkflow(task.id, { by: "person", workflowId: "wf-1" });
  }

  async function statusOf(id: string): Promise<TaskView> {
    return unit.tasks.get(id);
  }

  beforeEach(async () => {
    unit = await bootTaskUnit("task-workflow");
    workflows = new FakeWorkflows();
    runs = new FakeRuns();
    flow = new TaskFlowService();
    stop = bootFlow();
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  it("a run started by a task says so and runs the published version", async () => {
    workflows.publishedRevision = 3;
    const task = await workflowTask("Fix the build");
    await startTask(task);
    const call = workflows.calls.find((entry) => entry.kind === "run");
    expect(call?.request?.revision).toBe("published");
    expect(call?.cause).toEqual({ kind: "task", text: "Fix the build" });
  });

  it("done goes to review with its output", async () => {
    const task = await workflowTask();
    const started = await startTask(task);
    expect(started.status).toBe("in_progress");
    expect(started.runId).toBe("wf-run-1");
    expect(started.holder).toBeDefined();
    workflows.finish("wf-run-1", { status: "succeeded", output: "All done" });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const done = await statusOf(task.id);
    expect(done.holder).toBeUndefined();
    expect(done.attempts ?? 0).toBe(0);
    expect(done.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    const thread = await unit.tasks.wholeThread(task.id);
    const report = thread.find((row) => row.kind === "report");
    expect(report?.id).toBe("report-wf-run-1");
    expect(report?.text).toBe("All done");
    expect(report?.author).toBe("program");
  });

  it("a failure blocks with the reason", async () => {
    const task = await workflowTask();
    await startTask(task);
    workflows.finish("wf-run-1", { status: "failed", error: "boom" });
    await until(async () => (await statusOf(task.id)).status === "blocked");
    const blocked = await statusOf(task.id);
    expect(blocked.holder).toBeUndefined();
    expect(blocked.waiting).toEqual({
      on: "external",
      who: "person",
      why: "boom",
    });
  });

  it("a gate waits for the person and goes on", async () => {
    const task = await workflowTask();
    const started = await startTask(task);
    const holder = started.holder;
    workflows.finish("wf-run-1", {
      status: "awaiting_human",
      pendingNodeId: "gate",
    });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const waiting = await statusOf(task.id);
    expect(waiting.holder).toBe(holder);
    expect(waiting.waiting).toEqual({
      on: "person",
      who: "person",
      why: 'The workflow waits at "gate"',
    });
    workflows.finish("wf-run-1", { status: "running" });
    await until(async () => (await statusOf(task.id)).status === "in_progress");
    const again = await statusOf(task.id);
    expect(again.waiting).toBeUndefined();
    expect(again.holder).toBe(holder);
  });

  it("a paused workflow leaves the card waiting for the person, and it goes back when it goes on", async () => {
    const task = await workflowTask();
    const started = await startTask(task);
    const holder = started.holder;
    workflows.finish("wf-run-1", { status: "paused" });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const waiting = await statusOf(task.id);
    expect(waiting.holder).toBe(holder);
    expect(waiting.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The workflow is paused",
    });
    workflows.finish("wf-run-1", { status: "running" });
    await until(async () => (await statusOf(task.id)).status === "in_progress");
    const again = await statusOf(task.id);
    expect(again.waiting).toBeUndefined();
    expect(again.holder).toBe(holder);
  });

  it("a task at a gate is not approved", async () => {
    const task = await workflowTask();
    await startTask(task);
    workflows.finish("wf-run-1", {
      status: "awaiting_human",
      pendingNodeId: "gate",
    });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const approved = await flow
      .approve(task.id, { by: "person" })
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect(approved).toBeInstanceOf(TaskTransitionError);
    expect((approved as Error).message).toContain(
      "The workflow waits for an answer: give it in the workflow"
    );
    const stopped = await flow
      .stop(task.id, { by: "person" })
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect(stopped).toBeInstanceOf(TaskTransitionError);
    expect((stopped as Error).message).toContain(
      "A workflow is not stopped: cancel the task, or the run in the workflow"
    );
  });

  it("moving a gated task to blocked cancels its run", async () => {
    const task = await workflowTask();
    await startTask(task);
    workflows.finish("wf-run-1", {
      status: "awaiting_human",
      pendingNodeId: "gate",
    });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const moved = await flow.move(task.id, "blocked", { by: "person" });
    expect(moved.status).toBe("blocked");
    expect(moved.holder).toBeUndefined();
    expect(
      workflows.calls
        .filter((call) => call.kind === "cancel")
        .map((call) => call.runId)
    ).toContain("wf-run-1");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await statusOf(task.id)).status).toBe("blocked");
  });

  it("refusing a gated task move to todo changes nothing", async () => {
    const task = await workflowTask();
    const started = await startTask(task);
    workflows.finish("wf-run-1", {
      status: "awaiting_human",
      pendingNodeId: "gate",
    });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const error = await flow
      .move(task.id, "todo", { by: "person" })
      .then(() => undefined)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as Error).message).toContain(
      "cannot move from in_review to todo"
    );
    const after = await statusOf(task.id);
    expect(after.status).toBe("in_review");
    expect(after.holder).toBe(started.holder);
    expect(workflows.isActive("wf-run-1")).toBe(true);
    expect(
      workflows.calls.filter((call) => call.kind === "cancel")
    ).toHaveLength(0);
  });

  it("moving a gated task to in_review changes nothing", async () => {
    const task = await workflowTask();
    const started = await startTask(task);
    workflows.finish("wf-run-1", {
      status: "awaiting_human",
      pendingNodeId: "gate",
    });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const same = await flow.move(task.id, "in_review", { by: "person" });
    expect(same.status).toBe("in_review");
    expect(same.holder).toBe(started.holder);
    expect(workflows.isActive("wf-run-1")).toBe(true);
    expect(
      workflows.calls.filter((call) => call.kind === "cancel")
    ).toHaveLength(0);
  });

  it("cancelling the task cancels the run", async () => {
    const task = await workflowTask();
    await startTask(task);
    const cancelled = await flow.cancel(task.id, { by: "person" });
    expect(cancelled.status).toBe("cancelled");
    expect(
      workflows.calls.filter((call) => call.kind === "cancel").map((call) => call.runId)
    ).toContain("wf-run-1");
  });

  it("a run cancelled from its page waits for the person", async () => {
    const task = await workflowTask();
    await startTask(task);
    workflows.finish("wf-run-1", { status: "cancelled" });
    await until(async () => (await statusOf(task.id)).status === "blocked");
    const blocked = await statusOf(task.id);
    expect(blocked.holder).toBeUndefined();
    expect(blocked.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The workflow was cancelled",
    });
  });

  it("the end of an old run changes nothing", async () => {
    const task = await workflowTask();
    await startTask(task);
    const second = await flow.startWorkflow(task.id, {
      by: "person",
      workflowId: "wf-1",
      force: true,
    });
    expect(second.runId).toBe("wf-run-2");
    workflows.finish("wf-run-1", { status: "succeeded", output: "old" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    const current = await statusOf(task.id);
    expect(current.status).toBe("in_progress");
    expect(current.runId).toBe("wf-run-2");
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.some((row) => row.id === "report-wf-run-1")).toBe(false);
  });

  it("a run that ends before its id is stored still finishes its task", async () => {
    const task = await workflowTask();
    workflows.emitDuringRun = (view, taskId) => {
      if (!taskId) return;
      workflows.finish(view.id, { status: "succeeded", output: "Early" });
    };
    await startTask(task);
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const done = await statusOf(task.id);
    expect(done.holder).toBeUndefined();
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.find((row) => row.id === "report-wf-run-1")?.text).toBe("Early");
  });

  it("the same end twice counts once", async () => {
    const task = await workflowTask();
    await startTask(task);
    workflows.finish("wf-run-1", { status: "succeeded", output: "Once" });
    workflows.finish("wf-run-1", { status: "succeeded", output: "Once" });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.filter((row) => row.kind === "report")).toHaveLength(1);
  });

  it("asking for changes starts a new run with the text", async () => {
    const task = await workflowTask("Workflow task");
    await startTask(task);
    workflows.finish("wf-run-1", { status: "succeeded", output: "First" });
    await until(async () => (await statusOf(task.id)).status === "in_review");
    const changed = await flow.requestChanges(task.id, {
      by: "person",
      text: "Change the intro",
    });
    expect(changed.status).toBe("in_progress");
    expect(changed.runId).toBe("wf-run-2");
    const second = workflows.calls.filter((call) => call.kind === "run")[1];
    expect(second?.runId).toBe("wf-run-2");
    expect(String(second?.request?.input)).toContain("Change the intro");
  });

  it("given to an agent, the workflow stops", async () => {
    const task = await workflowTask();
    await startTask(task);
    const assigned = await flow.assign(
      task.id,
      { kind: "agent", agentProfileId: "agent-1" },
      { by: "person" }
    );
    expect(
      workflows.calls.filter((call) => call.kind === "cancel").map((call) => call.runId)
    ).toContain("wf-run-1");
    expect(assigned.workflowId).toBeUndefined();
    expect(assigned.agentProfileId).toBe("agent-1");
    expect(assigned.runId).toBe("agentic-1");
    expect(assigned.status).toBe("in_progress");
  });

  it("after a restart: a gate goes on waiting, an end that was missed is handled, a run that was cut waits for the person", async () => {
    stop();
    const gate = await unit.tasks.create({ title: "Gate", status: "todo" });
    await unit.tasks.settle(gate.id, { status: "in_progress", holder: "h1" });
    await unit.tasks.setRoute(gate.id, { workflowId: "wf-1", runId: "run-gate" });
    await unit.tasks.settle(gate.id, { status: "in_review" });

    const ended = await unit.tasks.create({ title: "Ended", status: "todo" });
    await unit.tasks.settle(ended.id, { status: "in_progress", holder: "h2" });
    await unit.tasks.setRoute(ended.id, { workflowId: "wf-1", runId: "run-end" });

    const cut = await unit.tasks.create({ title: "Cut", status: "todo" });
    await unit.tasks.settle(cut.id, { status: "in_progress", holder: "h3" });
    await unit.tasks.setRoute(cut.id, { workflowId: "wf-1", runId: "run-cut" });

    workflows.runs.set(
      "run-gate",
      runView({
        id: "run-gate",
        workflowId: "wf-1",
        status: "awaiting_human",
        pendingNodeId: "gate",
      })
    );
    workflows.runs.set(
      "run-end",
      runView({
        id: "run-end",
        workflowId: "wf-1",
        status: "succeeded",
        output: "Finished",
      })
    );
    workflows.runs.set(
      "run-cut",
      runView({ id: "run-cut", workflowId: "wf-1", status: "running" })
    );

    const recovery = new TaskFlowService();
    const stopRecovery = recovery.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        runtimeForRun: async () => ({ approvalMode: undefined }),
        getStored: async () => ({ name: "Worker" }),
        list: async () => [],
      } as any,
      sessions: {
        isClosing: () => false,
        isTurnRunning: () => false,
        cancelRunningTurns: vi.fn(),
      } as any,
      workflows: workflows as any,
    });
    await recovery.recover();
    stopRecovery();

    const gateAfter = await statusOf(gate.id);
    expect(gateAfter.status).toBe("in_review");
    expect(gateAfter.holder).toBe("h1");
    expect(gateAfter.waiting).toEqual({
      on: "person",
      who: "person",
      why: 'The workflow waits at "gate"',
    });
    const endedAfter = await statusOf(ended.id);
    expect(endedAfter.status).toBe("in_review");
    expect(endedAfter.holder).toBeUndefined();
    expect(endedAfter.waiting?.why).toBe("Ready for approval");
    expect(
      (await unit.tasks.wholeThread(ended.id)).find(
        (row) => row.id === "report-run-end"
      )?.text
    ).toBe("Finished");
    const cutAfter = await statusOf(cut.id);
    expect(cutAfter.status).toBe("blocked");
    expect(cutAfter.holder).toBeUndefined();
    expect(cutAfter.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The server stopped while the workflow ran. Try again starts it from the first block.",
    });
    expect(
      workflows.calls.some(
        (call) =>
          call.kind === "cancel" &&
          call.runId === "run-cut" &&
          call.reason === "The server stopped"
      )
    ).toBe(true);
  });
});
