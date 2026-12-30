import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskRoutingService } from "../../../../src/backend/core/task/TaskRoutingService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import {
  budgetReachedText,
  budgetText,
  type BudgetStop,
} from "../../../../src/backend/core/task/budget";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface RecordedCall {
  kind: "start" | "continue" | "cancel";
  runId?: string;
  request?: Record<string, any>;
  input?: Record<string, any>;
  reason?: string;
}

class FakeRuns {
  calls: RecordedCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;
  failStart?: Error;
  failContinue?: Error;
  holdStart?: (request: Record<string, any>, runId: string) => Promise<void> | undefined;
  holdContinue?: (runId: string, input: Record<string, any>) => Promise<void> | undefined;
  endInsideStart?: (view: AgenticRunView) => Partial<AgenticRunView> | undefined;
  endOnCancel?: boolean;
  /** Runs started and not ended or cancelled since. */
  active = new Set<string>();
  /** A wait before the run answers, for the overlapping random test. */
  pause?: () => Promise<void>;

  async start(request: Record<string, any>, ..._args: any[]) {
    if (this.pause) await this.pause();
    if (this.failStart) throw this.failStart;
    if (request.approve) await request.approve();
    const runId = `run-${++this.counter}`;
    const hold = this.holdStart?.(request, runId);
    if (hold) await hold;
    this.calls.push({ kind: "start", runId, request });
    const view: AgenticRunView = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 3,
        maxChildren: 3,
        maxSteps: 4,
        maxTokens: 1000,
        maxOutputTokensPerCall: 1000,
      },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...(request.taskId ? { taskId: request.taskId } : {}),
      turn: 1,
    };
    this.views.set(runId, view);
    this.active.add(runId);
    if (this.endInsideStart) {
      const patch = this.endInsideStart(view);
      if (patch) this.finish(runId, patch);
    }
    if (request.wait) {
      return await this.waitForRun(runId);
    }
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>, ..._args: any[]) {
    if (this.pause) await this.pause();
    if (this.failContinue) throw this.failContinue;
    const hold = this.holdContinue?.(runId, input);
    if (hold) await hold;
    this.calls.push({ kind: "continue", runId, input });
    const current = this.views.get(runId)!;
    const next: AgenticRunView = {
      ...current,
      turn: current.turn + 1,
      status: "running",
      content: undefined,
    };
    this.views.set(runId, next);
    this.active.add(runId);
    return next;
  }

  async cancel(runId: string, reason?: string, ..._args: any[]) {
    if (this.pause) await this.pause();
    this.calls.push({ kind: "cancel", runId, reason });
    const active = this.active.has(runId);
    if (active && this.endOnCancel && this.views.has(runId)) {
      this.finish(runId, { status: "cancelled" });
    }
    return { runId, cancelled: active };
  }

  async get(runId: string) {
    return this.views.get(runId)!;
  }

  waitForRun(runId: string): Promise<AgenticRunView> {
    const current = this.views.get(runId);
    if (current && current.status !== "running") {
      return Promise.resolve(current);
    }
    return new Promise((resolve) => {
      const stop = this.onRunEnd((view) => {
        if (view.runId !== runId) return;
        stop();
        resolve(view);
      });
    });
  }

  onRunEnd(listener: (view: AgenticRunView) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  viewOf(runId: string): AgenticRunView {
    return this.views.get(runId)!;
  }

  finish(runId: string, patch: Partial<AgenticRunView>) {
    const current = this.views.get(runId)!;
    const view = { ...current, ...patch } as AgenticRunView;
    this.views.set(runId, view);
    this.active.delete(runId);
    for (const listener of [...this.listeners]) listener(view);
    return view;
  }

  deliver(view: AgenticRunView) {
    for (const listener of [...this.listeners]) listener(view);
  }

  starts(): RecordedCall[] {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues(): RecordedCall[] {
    return this.calls.filter((call) => call.kind === "continue");
  }

  cancels(): RecordedCall[] {
    return this.calls.filter((call) => call.kind === "cancel");
  }
}

class FakeWorkflows {
  calls: Array<{ kind: "run" | "cancel"; id: string; request?: Record<string, any>; reason?: string }> = [];
  active = new Set<string>();
  counter = 0;
  listeners = new Set<(view: Record<string, any>, taskId?: string) => void>();

  async run(
    id: string,
    request: Record<string, any> = {},
    overrides: { approve?: () => Promise<unknown> } = {}
  ) {
    if (overrides.approve) await overrides.approve();
    const runId = `wf-run-${++this.counter}`;
    this.calls.push({ kind: "run", id, request });
    this.active.add(runId);
    return { id: runId, workflowId: id, status: "running", input: request.input ?? "", results: [], costByBlock: {}, totalCost: 0, totalTokens: 0, currency: "USD" };
  }

  async cancelRun(runId: string, reason?: string) {
    this.calls.push({ kind: "cancel", id: runId, reason });
    const active = this.active.delete(runId);
    return { runId, cancelled: active, status: active ? "cancelled" : "running" };
  }

  async getRun(runId: string) {
    throw new Error(`No run ${runId}`);
  }

  isActive(runId: string): boolean {
    return this.active.has(runId);
  }

  onRunState(listener: (view: Record<string, any>, taskId?: string) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  starts() {
    return this.calls.filter((call) => call.kind === "run");
  }
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function within<T>(
  work: Promise<T>,
  ms = 5000,
  label = "operation"
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} did not answer within ${ms} ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

describe("TaskFlowService over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let workflows: FakeWorkflows;
  let profiles: AgentProfileService;
  let agentId: string;
  let closing = false;
  let stop: () => void;
  let runtimeGate: ((id: string) => Promise<void> | undefined) | undefined;

  beforeEach(async () => {
    closing = false;
    runtimeGate = undefined;
    unit = await bootScopingUnit("harness-task-flow");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const agent = await profiles.create({
      name: "Worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    agentId = agent.id;
    runs = new FakeRuns();
    workflows = new FakeWorkflows();
    flow = new TaskFlowService();
    stop = flow.initialize({
      workflows,
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) => {
          const wait = runtimeGate?.(id);
          if (wait) await wait;
          return (profiles.runtimeForRun as any)(id, place, ...args);
        },
      } as any,
      permissions: {
        approveAgentStart: async (
          mode: string | undefined,
          approve?: () => Promise<unknown>
        ) => {
          if ((mode === "auto" || mode === "full") && approve) await approve();
        },
      },
      sessions: { isClosing: () => closing } as any,
    });
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  async function drain(): Promise<void> {
    for (let round = 0; round < 40; round += 1) {
      const pending = [...(flow as any).taskQueues.values()] as Promise<void>[];
      const choosing = (flow as any).choosing as Promise<void>;
      if (!pending.length) {
        await new Promise((resolve) => setTimeout(resolve, 1));
        const still = [...(flow as any).taskQueues.values()];
        if (!still.length && (flow as any).choosing === choosing) return;
      }
      await Promise.all([...pending, choosing]);
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  async function taskWithAgent(extra: Record<string, any> = {}) {
    return unit.tasks.create({
      title: "Task",
      status: "todo",
      agentProfileId: agentId,
      ...extra,
    });
  }

  async function asChild(task: { id: string }, requester = "parent-session") {
    await unit.tasks.settle(task.id, { requesterSessionId: requester });
    return task;
  }

  async function waitUntil(check: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("condition never held");
  }

  it("starts once when asked twice at the same time", async () => {
    const task = await taskWithAgent({ title: "Twice" });
    const results = await Promise.allSettled([
      flow.start(task.id, { by: "person" }),
      flow.start(task.id, { by: "person" }),
    ]);
    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter((entry) => entry.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(TaskTransitionError);
    expect(rejected[0].reason.code).toBe(409);
    expect(runs.starts()).toHaveLength(1);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.runId).toBe("run-1");
  });

  it("done goes to review with the report in the thread", async () => {
    const task = await taskWithAgent({ title: "Report" });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", {
      status: "done",
      content: "Did the work.\nSTATUS: DONE",
    });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    expect(stored.holder).toBeUndefined();
    expect(stored.attempts).toBe(0);
    const thread = await unit.tasks.wholeThread(task.id);
    const report = thread.find((row) => row.id === "report-run-1-1");
    expect(report?.kind).toBe("report");
    expect(report?.text).toBe("Did the work.\nSTATUS: DONE");
  });

  it("blocked keeps the reason and who", async () => {
    const task = await taskWithAgent({ title: "Blocked" });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", {
      status: "done",
      content: "Partial.\nSTATUS: BLOCKED - needs a token",
    });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting).toEqual({
      on: "external",
      who: "person",
      why: "needs a token",
    });
  });

  it("asks once for the status line, then counts a failure", async () => {
    const task = await taskWithAgent({ title: "No status" });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", { status: "done", content: "I did the work." });
    await drain();
    expect(runs.continues()).toHaveLength(1);
    expect(runs.continues()[0].input?.prompt).toContain(
      "Your report has no status line."
    );
    let stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.attempts ?? 0).toBe(0);

    runs.finish("run-1", { status: "done", content: "Still no line." });
    await drain();
    stored = await unit.tasks.get(task.id);
    expect(stored.attempts).toBe(1);
    expect(runs.continues()).toHaveLength(2);
    expect(runs.continues()[1].input?.prompt).toContain(
      "The last run stopped:"
    );
  });

  it("tries again twice and stops at the third failure", async () => {
    const task = await taskWithAgent({ title: "Fails" });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", { status: "error", error: "boom" });
    await drain();
    expect((await unit.tasks.get(task.id)).attempts).toBe(1);
    expect(runs.continues()).toHaveLength(1);
    runs.finish("run-1", { status: "error", error: "boom" });
    await drain();
    expect((await unit.tasks.get(task.id)).attempts).toBe(2);
    expect(runs.continues()).toHaveLength(2);
    runs.finish("run-1", { status: "error", error: "boom" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.attempts).toBe(3);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Failed 3 times: boom",
    });
    expect(runs.continues()).toHaveLength(2);
  });

  it("a try after a failure stores its calls with the number of the try", async () => {
    const task = await taskWithAgent({ title: "Count tries" });
    await flow.start(task.id, { by: "person" });
    expect(runs.starts()).toHaveLength(1);
    expect(runs.starts()[0].request.attempt).toBe(1);
    runs.finish("run-1", { status: "error", error: "boom" });
    await drain();
    expect(runs.continues()).toHaveLength(1);
    expect(runs.continues()[0].input.attempt).toBe(2);
    runs.finish("run-1", { status: "error", error: "boom" });
    await drain();
    expect(runs.continues()).toHaveLength(2);
    expect(runs.continues()[1].input.attempt).toBe(3);
    expect((await unit.tasks.get(task.id)).attempts).toBe(2);
  });

  it("starts what waited when the last need is done, by priority and age, three at a time", async () => {
    const done = await unit.tasks.create({ title: "Done need", status: "done" });
    const older = await asChild(
      await taskWithAgent({ title: "Older high", priority: "high" })
    );
    await new Promise((resolve) => setTimeout(resolve, 2));
    const critical = await asChild(
      await taskWithAgent({
        title: "Critical",
        priority: "critical",
      })
    );
    await new Promise((resolve) => setTimeout(resolve, 2));
    const newerHigh = await asChild(
      await taskWithAgent({ title: "Newer high", priority: "high" })
    );
    await new Promise((resolve) => setTimeout(resolve, 2));
    const medium = await asChild(
      await taskWithAgent({ title: "Medium", priority: "medium" })
    );
    const low = await asChild(
      await taskWithAgent({ title: "Low", priority: "low" })
    );
    for (const task of [older, critical, newerHigh, medium, low]) {
      await unit.tasks.setDependencies(task.id, [done.id]);
    }
    const approver = await unit.tasks.create({
      title: "Approver",
      status: "in_review",
      agentProfileId: agentId,
    });

    await flow.approve(approver.id, { by: "person" });
    await drain();
    await waitUntil(async () => runs.starts().length === 3);
    const started = runs.starts().map((call) => call.request?.taskId);
    expect(started).toEqual([critical.id, older.id, newerHigh.id]);
    const statuses = await Promise.all(
      [older, critical, newerHigh, medium, low].map(
        async (task) => (await unit.tasks.get(task.id)).status
      )
    );
    expect(statuses).toEqual([
      "in_progress",
      "in_progress",
      "in_progress",
      "todo",
      "todo",
    ]);
  });

  it("a task the program starts gets the contextual arguments as they came", async () => {
    const done = await unit.tasks.create({ title: "Done need", status: "done" });
    const waiting = await asChild(
      await taskWithAgent({ title: "Waits for the need" })
    );
    await unit.tasks.setDependencies(waiting.id, [done.id]);
    const approver = await unit.tasks.create({
      title: "Approver",
      status: "in_review",
      agentProfileId: agentId,
    });
    const get = vi.spyOn(unit.tasks, "get");
    const settle = vi.spyOn(unit.tasks, "settle");
    let calls: unknown[][];
    let waitingGets: unknown[][];
    try {
      await flow.approve(approver.id, { by: "person" });
      await drain();
      await waitUntil(async () => runs.starts().length === 1);
      // Snapshot before the spies are restored, which clears their recorded calls.
      calls = [...get.mock.calls, ...settle.mock.calls];
      waitingGets = get.mock.calls.filter(([id]) => id === waiting.id);
    } finally {
      get.mockRestore();
      settle.mockRestore();
    }
    expect(runs.starts()[0].request?.taskId).toBe(waiting.id);
    expect(calls.length).toBeGreaterThan(0);
    expect(waitingGets.length).toBeGreaterThan(0);
    expect(waitingGets.flat().includes(false)).toBe(false);
    expect(calls.some((args) => args.includes(false))).toBe(false);
  });

  it("a cancelled need blocks and names it", async () => {
    const need = await taskWithAgent({ title: "Needed" });
    const waiting = await taskWithAgent({ title: "Waiting" });
    await unit.tasks.setDependencies(waiting.id, [need.id]);
    await flow.cancel(need.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(waiting.id);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting).toEqual({
      on: "task",
      who: need.id,
      why: "Needed was cancelled",
    });
  });

  it("cancel stops the run and the open tasks below, and they never start again", async () => {
    const top = await taskWithAgent({ title: "Top" });
    const middle = await taskWithAgent({ title: "Middle", parentId: top.id });
    const bottom = await taskWithAgent({ title: "Bottom", parentId: middle.id });
    await flow.start(top.id, { by: "person" });
    expect(runs.starts()).toHaveLength(1);

    await flow.cancel(top.id, { by: "person", reason: "stop" });
    await drain();
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    for (const task of [top, middle, bottom]) {
      expect((await unit.tasks.get(task.id)).status).toBe("cancelled");
    }
    runs.finish("run-1", { status: "cancelled" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    expect(runs.continues()).toHaveLength(0);
    expect((await unit.tasks.get(top.id)).status).toBe("cancelled");
  });

  it("the end of an older run changes nothing", async () => {
    const task = await taskWithAgent({ title: "Old end" });
    await flow.start(task.id, { by: "person" });
    await flow.start(task.id, { by: "person", force: true });
    const stored = await unit.tasks.get(task.id);
    expect(stored.runId).toBe("run-2");
    runs.finish("run-1", { status: "done", content: "STATUS: DONE" });
    await drain();
    expect((await unit.tasks.get(task.id)).status).toBe("in_progress");
    expect(
      (await unit.tasks.wholeThread(task.id)).filter((row) => row.kind === "report")
    ).toHaveLength(0);

    const review = await taskWithAgent({ title: "Turned" });
    await flow.start(review.id, { by: "person" });
    runs.finish("run-3", { status: "done", content: "First\nSTATUS: DONE" });
    await drain();
    await flow.start(review.id, { by: "person" });
    expect(runs.continues()).toHaveLength(1);
    const stale = {
      ...runs.viewOf("run-3"),
      turn: 1,
      status: "done" as const,
      content: "Old turn\nSTATUS: DONE",
    };
    runs.deliver(stale);
    await drain();
    expect(
      (await unit.tasks.wholeThread(review.id)).filter((row) => row.kind === "report")
    ).toHaveLength(1);
  });

  it("the same end delivered twice counts once, also after a continue", async () => {
    const task = await taskWithAgent({ title: "Twice end" });
    await flow.start(task.id, { by: "person" });
    const first = runs.finish("run-1", {
      status: "done",
      content: "First\nSTATUS: DONE",
    });
    await drain();
    await waitUntil(
      async () =>
        (await unit.tasks.wholeThread(task.id)).filter((row) => row.kind === "report")
          .length === 1
    );
    runs.deliver(first);
    await drain();
    expect(
      (await unit.tasks.wholeThread(task.id)).filter((row) => row.kind === "report")
    ).toHaveLength(1);

    await flow.start(task.id, { by: "person" });
    expect(runs.continues()).toHaveLength(1);
    const second = runs.finish("run-1", {
      status: "done",
      content: "Second\nSTATUS: DONE",
    });
    await drain();
    runs.deliver(second);
    runs.deliver(first);
    await drain();
    const rows = (await unit.tasks.wholeThread(task.id)).filter(
      (row) => row.kind === "report"
    );
    expect(rows.map((row) => row.id)).toEqual([
      "report-run-1-1",
      "report-run-1-2",
    ]);
    expect((await unit.tasks.get(task.id)).status).toBe("in_review");
  });

  it("retry does not wait for itself", async () => {
    const task = await taskWithAgent({ title: "Retry" });
    await flow.start(task.id, { by: "person" });
    for (let index = 0; index < 3; index += 1) {
      runs.finish("run-1", { status: "error", error: "boom" });
      await drain();
    }
    expect((await unit.tasks.get(task.id)).status).toBe("blocked");
    const started = Date.now();
    const retried = await flow.retry(task.id, { by: "person" });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(retried.status).toBe("in_progress");
    expect(retried.attempts).toBe(0);
    expect(runs.continues()).toHaveLength(3);
  });

  it("two needs that end together start three tasks and no more", async () => {
    const firstNeed = await unit.tasks.create({
      title: "First need",
      status: "in_review",
    });
    const secondNeed = await unit.tasks.create({
      title: "Second need",
      status: "in_review",
    });
    const waiting = [];
    for (let index = 0; index < 4; index += 1) {
      const task = await asChild(
        await taskWithAgent({ title: `Waiting ${index}` })
      );
      await unit.tasks.setDependencies(task.id, [firstNeed.id, secondNeed.id]);
      waiting.push(task);
    }
    await Promise.all([
      flow.approve(firstNeed.id, { by: "person" }),
      flow.approve(secondNeed.id, { by: "person" }),
    ]);
    await drain();
    await waitUntil(
      async () =>
        runs
          .starts()
          .filter((call) => waiting.some((task) => task.id === call.request?.taskId))
          .length >= 3
    );
    await drain();
    const startedWaiting = runs
      .starts()
      .map((call) => call.request?.taskId)
      .filter((id) => waiting.some((task) => task.id === id));
    expect(startedWaiting).toHaveLength(3);
    const statuses = await Promise.all(
      waiting.map(async (task) => (await unit.tasks.get(task.id)).status)
    );
    expect(statuses.filter((status) => status === "in_progress")).toHaveLength(3);
    expect(statuses.filter((status) => status === "todo")).toHaveLength(1);
  });

  it("a task of a workflow given to an agent starts a new run", async () => {
    const task = await unit.tasks.create({
      title: "Workflow task",
      status: "todo",
    });
    await unit.tasks.setRoute(task.id, {
      workflowId: "wf-1",
      runId: "old-wf-run",
    });
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      flow,
    });
    const routed = await routing.route(task.id, {
      target: "agent",
      agentProfileId: agentId,
    });
    expect(routed.status).toBe("routed");
    expect(
      workflows.calls
        .filter((call) => call.kind === "cancel")
        .map((call) => call.id)
    ).toContain("old-wf-run");
    expect(runs.starts()).toHaveLength(1);
    const stored = await unit.tasks.get(task.id);
    expect(stored.workflowId).toBeUndefined();
    expect(stored.agentProfileId).toBe(agentId);
    expect(stored.runId).toBe("run-1");

    const linked = await routing.route(task.id, {
      target: "agent",
      agentProfileId: agentId,
    });
    expect(linked.status).toBe("linked");
    expect(runs.starts()).toHaveLength(1);
  });

  it("a run that ends before `start` stored its id still finishes its task", async () => {
    const task = await taskWithAgent({ title: "Fast end" });
    runs.endInsideStart = () => ({
      status: "done",
      content: "Finished fast.\nSTATUS: DONE",
    });
    await flow.start(task.id, { by: "person" });
    await drain();
    await waitUntil(
      async () =>
        (await unit.tasks.wholeThread(task.id)).some((row) => row.id === "report-run-1-1")
    );
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.runId).toBe("run-1");
    const report = (await unit.tasks.wholeThread(task.id)).find(
      (row) => row.id === "report-run-1-1"
    );
    expect(report?.text).toContain("Finished fast.");
  });

  it("a start by the program that fails is blocked with the reason, and one by a person throws and goes back", async () => {
    const backlogged = await taskWithAgent({
      title: "Backlog program",
      status: "backlog",
    });
    const blocked = await flow.start(backlogged.id, { by: "program" });
    expect(blocked.status).toBe("blocked");
    expect(blocked.waiting?.why).toContain(
      "It could not start:"
    );
    expect(blocked.waiting?.why).toContain(
      "This agent has a wider mode: start it yourself"
    );
    expect(blocked.holder).toBeUndefined();
    expect((await unit.tasks.wholeThread(backlogged.id)).some((row) => row.kind === "warning")).toBe(true);

    const card = await taskWithAgent({ title: "Person card" });
    const failure = new Error("provider down");
    runs.failStart = failure;
    const error = await rejection(flow.start(card.id, { by: "person" }));
    expect(error).toBe(failure);
    const stored = await unit.tasks.get(card.id);
    expect(stored.status).toBe("todo");
    expect(stored.holder).toBeUndefined();
    expect((await unit.tasks.wholeThread(card.id)).some((row) => row.kind === "warning")).toBe(true);
  });

  it("the program does not start a card of a person whose agent is wider than the default", async () => {
    const done = await unit.tasks.create({ title: "Done", status: "done" });
    const card = await taskWithAgent({ title: "Person card with need" });
    await unit.tasks.setDependencies(card.id, [done.id]);
    const approver = await unit.tasks.create({
      title: "Approver",
      status: "in_review",
      agentProfileId: agentId,
    });
    await flow.approve(approver.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(card.id);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting?.on).toBe("person");
    expect(stored.waiting?.who).toBe("person");
    expect(stored.waiting?.why).toContain("It could not start:");
    expect(stored.waiting?.why).toContain(
      "This agent has a wider mode: start it yourself"
    );
  });

  it("no agent and open needs are refused with their reason", async () => {
    const noAgent = await unit.tasks.create({ title: "No agent", status: "todo" });
    const noAgentError = await rejection(
      flow.start(noAgent.id, { by: "person" })
    );
    expect(noAgentError).toBeInstanceOf(TaskTransitionError);
    expect((noAgentError as TaskTransitionError).message).toContain(
      "Choose an agent first"
    );

    const need = await taskWithAgent({ title: "Open need" });
    const task = await taskWithAgent({ title: "Waits" });
    await unit.tasks.setDependencies(task.id, [need.id]);
    const needsError = await rejection(flow.start(task.id, { by: "person" }));
    expect(needsError).toBeInstanceOf(TaskTransitionError);
    expect((needsError as TaskTransitionError).message).toContain(
      "Waits for: Open need"
    );
  });

  it("a run stopped from its conversation waits for the person and is not tried again", async () => {
    const task = await taskWithAgent({ title: "Stopped" });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", { status: "cancelled" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Stopped from its conversation",
    });
    expect(runs.continues()).toHaveLength(0);
  });

  it("a run cut by the closing server is left as it is", async () => {
    const task = await taskWithAgent({ title: "Closing" });
    await flow.start(task.id, { by: "person" });
    closing = true;
    runs.finish("run-1", { status: "cancelled" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.runId).toBe("run-1");
    expect(runs.continues()).toHaveLength(0);
  });

  it("r2-6: approving one task while another is cancelled does not stop the flow", async () => {
    const need = await unit.tasks.create({
      title: "Approved need",
      status: "in_review",
      requesterSessionId: "req-1",
    });
    const dependent = await asChild(
      await taskWithAgent({ title: "Waiting dependent" }),
      "req-1"
    );
    await unit.tasks.setDependencies(dependent.id, [need.id]);
    const other = await unit.tasks.create({
      title: "Other approver",
      status: "in_review",
    });
    const originalClaim = unit.tasks.claim.bind(unit.tasks);
    let claimed!: () => void;
    const claimedGate = new Promise<void>((resolve) => {
      claimed = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    unit.tasks.claim = async (id, claim, ...args) => {
      const result = await originalClaim(id, claim, ...args);
      if (id === dependent.id) {
        claimed();
        await gate;
      }
      return result;
    };
    try {
      const approving = flow.approve(need.id, { by: "person" });
      await within(claimedGate, 5000, "claim of the dependent");
      const settled = await within(
        Promise.allSettled([
          approving,
          flow.cancel(dependent.id, { by: "person" }),
          flow.approve(other.id, { by: "person" }),
        ]),
        5000,
        "approve and cancel flow"
      );
      expect(settled.every((entry) => entry.status === "fulfilled")).toBe(true);
      release();
      await drain();
      await within(
        flow.approve(
          (await unit.tasks.create({ title: "Later", status: "in_review" })).id,
          { by: "person" }
        ),
        5000,
        "later approve"
      );
      expect((await unit.tasks.get(dependent.id)).status).toBe("cancelled");
      expect(runs.starts()).toHaveLength(0);
    } finally {
      release();
    }
  });

  it("2: a child starting when its parent is cancelled is stopped", async () => {
    const top = await taskWithAgent({ title: "Parent top" });
    const child = await taskWithAgent({ title: "Child start", parentId: top.id });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    runs.holdStart = (request) =>
      request.taskId === child.id ? gate : undefined;
    const starting = flow.start(child.id, { by: "person" });
    await waitUntil(async () => (runs as any).counter >= 1);
    const cancelling = flow.cancel(top.id, { by: "person", reason: "stop" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    await within(
      Promise.allSettled([starting, cancelling]),
      5000,
      "child start and parent cancel"
    );
    await drain();
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    expect((await unit.tasks.get(child.id)).status).toBe("cancelled");
    expect(runs.starts()).toHaveLength(1);
  });

  it("2: an end on a done task stores only its report", async () => {
    const task = await taskWithAgent({ title: "Done before end" });
    await flow.start(task.id, { by: "person" });
    await flow.move(task.id, "in_review", { by: "person" });
    await flow.approve(task.id, { by: "person" });
    runs.finish("run-1", { status: "done", content: "No status line here." });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(runs.continues()).toHaveLength(0);
    expect(
      (await unit.tasks.wholeThread(task.id)).some(
        (row) => row.id === "report-run-1-1"
      )
    ).toBe(true);
  });

  it("3: a long report still ends the task", async () => {
    const task = await taskWithAgent({ title: "Long report" });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", {
      status: "done",
      content: `${"x".repeat(200_050)}\nSTATUS: DONE`,
    });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    const report = (await unit.tasks.wholeThread(task.id)).find(
      (row) => row.id === "report-run-1-1"
    );
    expect(report?.text.length).toBeLessThanOrEqual(200_000);
    expect(report?.text).toContain("characters left out");
    expect(report?.text.trimEnd().endsWith("STATUS: DONE")).toBe(true);
  });

  it("4: a refused wide agent does not cancel the run before the question", async () => {
    const wide = await profiles.create({
      name: "Wide worker",
      persona: "Works far.",
      provider: "mock",
      model: "mock-model",
      tools: [],
      approvalMode: "full",
    });
    const task = await taskWithAgent({ title: "Wide force", agentProfileId: wide.id });
    await flow.start(task.id, { by: "person" });
    const refused = await within(
      rejection(
        flow.start(task.id, {
          by: "person",
          force: true,
          approve: async () => {
            throw new TaskTransitionError("A PIN is required");
          },
        })
      ),
      5000,
      "refused force start"
    );
    expect((refused as Error).message).toContain("A PIN is required");
    expect(runs.cancels()).toHaveLength(0);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.runId).toBe("run-1");
    const restarted = await flow.start(task.id, {
      by: "person",
      force: true,
      approve: async () => undefined,
    });
    expect(restarted.runId).toBe("run-2");
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
  });

  it("5: a program start that fails early leaves no holder", async () => {
    const doneNeed = await unit.tasks.create({ title: "Done", status: "done" });
    const ghost = await taskWithAgent({ title: "Deleted agent task" });
    await unit.tasks.setDependencies(ghost.id, [doneNeed.id]);
    await profiles.remove(agentId);
    const approver = await unit.tasks.create({
      title: "Approver",
      status: "in_review",
    });
    await within(
      flow.approve(approver.id, { by: "person" }),
      5000,
      "approve trigger"
    );
    await waitUntil(async () => {
      const current = await unit.tasks.get(ghost.id);
      return current.status === "blocked";
    });
    const stored = await unit.tasks.get(ghost.id);
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting?.on).toBe("person");
    expect(stored.waiting?.why).toContain("It could not start:");
    expect(runs.starts()).toHaveLength(0);
  });

  it("6: a refused continuation leaves the task waiting for a person", async () => {
    const task = await taskWithAgent({ title: "Refused continue" });
    await flow.start(task.id, { by: "person" });
    runs.failContinue = new Error("the agent is gone");
    runs.finish("run-1", { status: "error", error: "boom" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting?.on).toBe("person");
    expect(stored.waiting?.why).toContain("It could not continue:");
    expect(stored.waiting?.why).toContain("the agent is gone");
  });

  it("7: a refused change of agent does not keep the old run for the next start", async () => {
    const secondAgent = await profiles.create({
      name: "Second worker",
      persona: "Works too.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const task = await taskWithAgent({ title: "Rerouted" });
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      flow,
    });
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain();
    expect((await unit.tasks.get(task.id)).status).toBe("in_review");
    const need = await unit.tasks.create({
      title: "Open need",
      status: "in_review",
    });
    await unit.tasks.setDependencies(task.id, [need.id]);
    const refused = await rejection(
      routing.route(task.id, {
        target: "agent",
        agentProfileId: secondAgent.id,
      })
    );
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain("Waits for: Open need");
    const afterRefusal = await unit.tasks.get(task.id);
    expect(afterRefusal.agentProfileId).toBe(agentId);
    expect(afterRefusal.runId).toBe("run-1");
    expect(afterRefusal.sessionId).toBe("run-1");
    await unit.tasks.transition(need.id, "done");
    const routed = await routing.route(task.id, {
      target: "agent",
      agentProfileId: secondAgent.id,
    });
    expect(routed.status).toBe("routed");
    expect(runs.continues()).toHaveLength(0);
    expect(runs.starts()).toHaveLength(2);
    expect(runs.starts()[1].request?.rootAgentId).toBe(secondAgent.id);
    expect((await unit.tasks.get(task.id)).status).toBe("in_progress");
  });

  it("8: unroute of a running task cancels its run and frees the task", async () => {
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      flow,
    });
    const task = await taskWithAgent({ title: "Unroute running" });
    await flow.start(task.id, { by: "person" });
    const cleared = await routing.unroute(task.id);
    await drain();
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("todo");
    expect(stored.holder).toBeUndefined();
    expect(stored.agentProfileId).toBeUndefined();
    expect(stored.runId).toBeUndefined();
    expect(stored.sessionId).toBeUndefined();
    expect(cleared.status).toBe("todo");
  });

  it("9: more than three tasks of one requester never run", async () => {
    const requester = "req-9";
    const first = await asChild(
      await taskWithAgent({ title: "Runs one" }),
      requester
    );
    const second = await asChild(
      await taskWithAgent({ title: "Runs two" }),
      requester
    );
    await flow.start(first.id, { by: "person" });
    await flow.start(second.id, { by: "person" });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const third = await asChild(
      await taskWithAgent({ title: "Person third" }),
      requester
    );
    runs.holdStart = (request) =>
      request.taskId === third.id ? gate : undefined;
    const startingThird = flow.start(third.id, { by: "person" });
    await waitUntil(async () => (runs as any).counter >= 3);
    const doneNeed = await unit.tasks.create({ title: "Done", status: "done" });
    const waitingOne = await asChild(
      await taskWithAgent({ title: "Waiting one" }),
      requester
    );
    const waitingTwo = await asChild(
      await taskWithAgent({ title: "Waiting two" }),
      requester
    );
    await unit.tasks.setDependencies(waitingOne.id, [doneNeed.id]);
    await unit.tasks.setDependencies(waitingTwo.id, [doneNeed.id]);
    const approver = await unit.tasks.create({
      title: "Trigger",
      status: "in_review",
    });
    await flow.approve(approver.id, { by: "person" });
    await within((flow as any).choosing, 5000, "choosing queue");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const waitingIds = new Set([waitingOne.id, waitingTwo.id]);
    expect(
      runs.starts().filter((call) => waitingIds.has(call.request?.taskId))
    ).toHaveLength(0);
    release();
    await within(startingThird, 5000, "third start");
    await drain();
    const stored = await unit.tasks.get(third.id);
    expect(stored.status).toBe("in_progress");
    const started = runs
      .starts()
      .map((call) => call.request?.taskId)
      .filter((id) => id && [first.id, second.id, third.id, ...waitingIds].includes(id));
    expect(started).toHaveLength(3);
  });

  it("10: a forced start does not make the queued start mark the card blocked", async () => {
    const doneNeed = await unit.tasks.create({ title: "Done", status: "done" });
    const task = await taskWithAgent({ title: "Taken over" });
    await unit.tasks.setDependencies(task.id, [doneNeed.id]);
    const approver = await unit.tasks.create({
      title: "Trigger",
      status: "in_review",
    });
    let entered!: () => void;
    const enteredGate = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    runtimeGate = (id) => {
      if (id === agentId) {
        runtimeGate = undefined;
        entered();
        return gate;
      }
      return undefined;
    };
    const forced = flow.start(task.id, { by: "person", force: true });
    await within(enteredGate, 5000, "force start entering runtime");
    const approving = flow.approve(approver.id, { by: "person" });
    await waitUntil(async () => {
      const current = await unit.tasks.get(task.id);
      return Boolean(current.holder);
    });
    await within(approving, 5000, "approve trigger");
    release();
    await within(forced, 5000, "forced start");
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.waiting).toBeUndefined();
    expect(stored.runId).toBe("run-1");
    expect(runs.continues()).toHaveLength(0);
  });

  it("12: moving a running card by hand cancels its run first", async () => {
    const toTodo = await taskWithAgent({ title: "To todo" });
    await flow.start(toTodo.id, { by: "person" });
    await flow.move(toTodo.id, "todo", { by: "person" });
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    const storedTodo = await unit.tasks.get(toTodo.id);
    expect(storedTodo.status).toBe("todo");
    expect(storedTodo.holder).toBeUndefined();
    runs.finish("run-1", { status: "done", content: "Late.\nSTATUS: DONE" });
    await drain();
    expect((await unit.tasks.get(toTodo.id)).status).toBe("todo");
    expect(
      (await unit.tasks.wholeThread(toTodo.id)).filter((row) => row.kind === "report")
    ).toHaveLength(1);

    const toBlocked = await taskWithAgent({ title: "To blocked" });
    await flow.start(toBlocked.id, { by: "person" });
    await flow.move(toBlocked.id, "blocked", { by: "person" });
    expect(runs.cancels().map((call) => call.runId)).toContain("run-2");
    const storedBlocked = await unit.tasks.get(toBlocked.id);
    expect(storedBlocked.status).toBe("blocked");
    expect(storedBlocked.holder).toBeUndefined();
    expect(storedBlocked.waiting?.why).toBe("Moved by a person");
  });

  it("r2-1: a refused wide agent leaves the old agent, run and holder", async () => {
    const wide = await profiles.create({
      name: "Wide worker",
      persona: "Works wide.",
      provider: "mock",
      model: "mock-model",
      tools: [],
      approvalMode: "full",
    });
    const task = await taskWithAgent({ title: "Reroute wide" });
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      flow,
    });
    await flow.start(task.id, { by: "person" });
    const refused = await within(
      rejection(
        routing.route(task.id, {
          target: "agent",
          agentProfileId: wide.id,
          approve: async () => {
            throw new TaskTransitionError("A PIN is required");
          },
        })
      ),
      5000,
      "refused route"
    );
    expect((refused as Error).message).toContain("A PIN is required");
    const afterRefusal = await unit.tasks.get(task.id);
    expect(afterRefusal.status).toBe("in_progress");
    expect(afterRefusal.agentProfileId).toBe(agentId);
    expect(afterRefusal.runId).toBe("run-1");
    expect(afterRefusal.holder).toBeDefined();
    expect(runs.cancels()).toHaveLength(0);
    expect(runs.starts()).toHaveLength(1);

    const routed = await within(
      routing.route(task.id, {
        target: "agent",
        agentProfileId: wide.id,
        approve: async () => undefined,
      }),
      5000,
      "approved route"
    );
    expect(routed.status).toBe("routed");
    expect(routed.runId).toBe("run-2");
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.agentProfileId).toBe(wide.id);
    expect(stored.runId).toBe("run-2");
    expect(stored.holder).toBeDefined();
  });

  it("r2-3: unroute while the agent is still starting stops the run and frees the task", async () => {
    runs.endOnCancel = true;
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      flow,
    });
    const task = await taskWithAgent({ title: "Unroute starting" });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    runs.holdStart = (request) =>
      request.taskId === task.id ? gate : undefined;
    const starting = flow.start(task.id, { by: "person" });
    await within(
      (async () => {
        while ((runs as any).counter < 1) {
          await new Promise((resolve) => setTimeout(resolve, 2));
        }
      })(),
      5000,
      "start entering runs"
    );
    const unrouting = routing.unroute(task.id);
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    const settled = await within(
      Promise.allSettled([starting, unrouting]),
      5000,
      "start and unroute"
    );
    expect(settled.every((entry) => entry.status === "fulfilled")).toBe(true);
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("todo");
    expect(stored.holder).toBeUndefined();
    expect(stored.agentProfileId).toBeUndefined();
    expect(stored.runId).toBeUndefined();
    expect(stored.sessionId).toBeUndefined();
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    expect(runs.active.has("run-1")).toBe(false);
  });

  it("r2-3: a claimed task that lost its agent is blocked and freed, not left held", async () => {
    const need = await unit.tasks.create({ title: "Done", status: "done" });
    const task = await taskWithAgent({ title: "Claimed without agent" });
    await unit.tasks.setDependencies(task.id, [need.id]);
    const trigger = await unit.tasks.create({
      title: "Trigger",
      status: "in_review",
    });
    const originalClaim = unit.tasks.claim.bind(unit.tasks);
    let claimed!: () => void;
    const claimedGate = new Promise<void>((resolve) => {
      claimed = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    unit.tasks.claim = async (id, claim, ...args) => {
      const result = await originalClaim(id, claim, ...args);
      if (id === task.id) {
        claimed();
        await gate;
      }
      return result;
    };
    try {
      await flow.approve(trigger.id, { by: "person" });
      await within(claimedGate, 5000, "claim of the waiting task");
      await unit.tasks.setRoute(task.id, { agentProfileId: null });
      release();
      await waitUntil(async () => {
        const current = await unit.tasks.get(task.id);
        return current.status === "blocked" || current.status === "cancelled";
      });
      const stored = await unit.tasks.get(task.id);
      expect(stored.status).toBe("blocked");
      expect(stored.holder).toBeUndefined();
      expect(stored.waiting?.why).toContain("Choose an agent first");
      expect(runs.starts()).toHaveLength(0);
    } finally {
      release();
    }
  });

  it("r2-4: routing a running task to a workflow or a chat stops its agent and frees it", async () => {
    runs.endOnCancel = true;
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      workflows: {
        get: async (id: string) => ({ id, name: "Flow" }),
        run: async (id: string) => ({
          id: "wf-run-1",
          status: "running",
          workflowId: id,
        }),
        getRun: async (runId: string) => ({ id: runId, status: "running" }),
      },
      sessions: {
        create: async (input: { title?: string }) => ({
          sessionId: "chat-1",
          title: input.title,
        }),
        get: async (sessionId: string) => {
          if (!sessionId.startsWith("chat-")) throw new Error("session missing");
          return { sessionId };
        },
      },
      sessionLog: { append: async () => undefined },
      flow,
    });
    const toWorkflow = await taskWithAgent({ title: "To workflow" });
    await flow.start(toWorkflow.id, { by: "person" });
    const routedWorkflow = await within(
      routing.route(toWorkflow.id, { target: "workflow", workflowId: "wf-1" }),
      5000,
      "workflow route"
    );
    expect(routedWorkflow.status).toBe("routed");
    expect(routedWorkflow.runId).toBe("wf-run-1");
    const storedWorkflow = await unit.tasks.get(toWorkflow.id);
    expect(storedWorkflow.status).toBe("in_progress");
    expect(storedWorkflow.holder).toBeDefined();
    expect(storedWorkflow.workflowId).toBe("wf-1");
    expect(storedWorkflow.agentProfileId).toBeUndefined();
    expect(storedWorkflow.runId).toBe("wf-run-1");
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    expect(runs.active.has("run-1")).toBe(false);

    const toChat = await taskWithAgent({ title: "To chat" });
    await flow.start(toChat.id, { by: "person" });
    const routedChat = await within(
      routing.route(toChat.id, { target: "chat" }),
      5000,
      "chat route"
    );
    expect(routedChat.status).toBe("routed");
    expect(routedChat.sessionId).toBe("chat-1");
    const storedChat = await unit.tasks.get(toChat.id);
    expect(storedChat.status).toBe("todo");
    expect(storedChat.holder).toBeUndefined();
    expect(storedChat.sessionId).toBe("chat-1");
    expect(storedChat.runId).toBeUndefined();
    expect(storedChat.agentProfileId).toBeUndefined();
    expect(runs.cancels().map((call) => call.runId)).toContain("run-2");
    expect(runs.active.has("run-2")).toBe(false);
  });

  it("r2-5: approving a task sent to review by hand stops its agent before closing it", async () => {
    const task = await taskWithAgent({ title: "Approve active" });
    await flow.start(task.id, { by: "person" });
    await flow.move(task.id, "in_review", { by: "person" });
    expect(runs.active.has("run-1")).toBe(true);
    runs.endOnCancel = true;
    const approved = await within(
      flow.approve(task.id, { by: "person" }),
      5000,
      "approve"
    );
    expect(approved.status).toBe("done");
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(runs.active.has("run-1")).toBe(false);
  });

  it("r2-7: a run that was not active when the flow cancelled it is not remembered", async () => {
    const task = await taskWithAgent({ title: "Restarted run" });
    await flow.start(task.id, { by: "person" });
    runs.active.delete("run-1");
    await flow.move(task.id, "todo", { by: "person" });
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    await flow.start(task.id, { by: "person" });
    expect(runs.continues()).toHaveLength(1);
    runs.finish("run-1", { status: "cancelled" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Stopped from its conversation",
    });
  });

  it("r3-1: a route with wait true goes through the flow and stops the old run", async () => {
    runs.endOnCancel = true;
    let agentStarts = 0;
    let workflowWait: boolean | undefined;
    const secondAgent = await profiles.create({
      name: "Second worker",
      persona: "Works too.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      agentic: {
        start: async (request: Record<string, any>) => {
          agentStarts += 1;
          return {
            runId: `legacy-run-${agentStarts}`,
            status: "running",
            rootSessionId: `legacy-session-${agentStarts}`,
            rootAgentId: request.rootAgentId,
          };
        },
        get: async (runId: string) => ({ runId, status: "running" }),
      },
      workflows: {
        get: async (id: string) => ({ id, name: "Flow" }),
        run: async (
          id: string,
          request: { wait?: boolean }
        ) => {
          workflowWait = request.wait;
          return { id: "wf-run-1", status: "running", workflowId: id };
        },
        getRun: async (runId: string) => ({ id: runId, status: "running" }),
      },
      flow,
    });
    const task = await taskWithAgent({ title: "Wait through flow" });
    await flow.start(task.id, { by: "person" });
    expect(runs.active.has("run-1")).toBe(true);
    const routedAgent = await routing.route(task.id, {
      target: "agent",
      agentProfileId: secondAgent.id,
      wait: true,
    });
    expect(agentStarts).toBe(0);
    expect(routedAgent.status).toBe("routed");
    expect(routedAgent.runId).toBe("run-2");
    expect(runs.starts()[1].request?.wait).toBeUndefined();
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
    expect(runs.active.has("run-1")).toBe(false);
    const storedAgent = await unit.tasks.get(task.id);
    expect(storedAgent.status).toBe("in_progress");
    expect(storedAgent.agentProfileId).toBe(secondAgent.id);
    expect(storedAgent.runId).toBe("run-2");
    expect(storedAgent.holder).toBeDefined();

    const routedWorkflow = await routing.route(task.id, {
      target: "workflow",
      workflowId: "wf-1",
      wait: true,
    });
    expect(workflowWait).toBe(false);
    expect(routedWorkflow.status).toBe("routed");
    expect(routedWorkflow.runId).toBe("wf-run-1");
    expect(runs.cancels().map((call) => call.runId)).toContain("run-2");
    expect(runs.active.has("run-2")).toBe(false);
    const storedWorkflow = await unit.tasks.get(task.id);
    expect(storedWorkflow.status).toBe("todo");
    expect(storedWorkflow.workflowId).toBe("wf-1");
    expect(storedWorkflow.agentProfileId).toBeUndefined();
    expect(storedWorkflow.runId).toBe("wf-run-1");
    expect(storedWorkflow.holder).toBeUndefined();
  });

  it("r3-2: a refused wide workflow asks before anything is cancelled or written", async () => {
    let asked = 0;
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      workflows: {
        get: async (id: string) => ({ id, name: "Wide flow" }),
        checkApproval: async (
          _id: string,
          approve: () => Promise<unknown>
        ) => {
          await approve();
        },
        run: async (
          id: string,
          _request: Record<string, any>,
          overrides: { approve?: () => Promise<unknown> }
        ) => {
          if (overrides.approve) await overrides.approve();
          return { id: "wf-run-1", status: "running", workflowId: id };
        },
        getRun: async (runId: string) => ({ id: runId, status: "running" }),
      },
      flow,
    });
    const task = await taskWithAgent({ title: "Wide workflow" });
    await flow.start(task.id, { by: "person" });
    const refused = await within(
      rejection(
        routing.route(task.id, {
          target: "workflow",
          workflowId: "wf-1",
          approve: async () => {
            asked += 1;
            throw new TaskTransitionError("A PIN is required");
          },
        })
      ),
      5000,
      "refused workflow route"
    );
    expect((refused as Error).message).toContain("A PIN is required");
    expect(asked).toBe(1);
    expect(runs.cancels()).toHaveLength(0);
    expect(runs.active.has("run-1")).toBe(true);
    expect(workflows.starts()).toHaveLength(0);
    const afterRefusal = await unit.tasks.get(task.id);
    expect(afterRefusal.status).toBe("in_progress");
    expect(afterRefusal.agentProfileId).toBe(agentId);
    expect(afterRefusal.runId).toBe("run-1");
    expect(afterRefusal.workflowId).toBeUndefined();

    const routed = await within(
      routing.route(task.id, {
        target: "workflow",
        workflowId: "wf-1",
        approve: async () => {
          asked += 1;
        },
      }),
      5000,
      "approved workflow route"
    );
    expect(routed.status).toBe("routed");
    expect(routed.runId).toBe("wf-run-1");
    expect(asked).toBe(2);
    expect(workflows.starts()).toHaveLength(1);
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
  });

  it("r3-3: approving with an open child refuses before stopping the run", async () => {
    const task = await taskWithAgent({ title: "Parent review" });
    await flow.start(task.id, { by: "person" });
    await flow.move(task.id, "in_review", { by: "person" });
    const child = await unit.tasks.create({
      title: "Open child",
      status: "todo",
      parentId: task.id,
    });
    const refused = await rejection(flow.approve(task.id, { by: "person" }));
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain("Still open: Open child");
    expect(runs.cancels()).toHaveLength(0);
    expect(runs.active.has("run-1")).toBe(true);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.runId).toBe("run-1");

    await unit.tasks.transition(child.id, "cancelled");
    const approved = await flow.approve(task.id, { by: "person" });
    expect(approved.status).toBe("done");
    expect(runs.cancels().map((call) => call.runId)).toContain("run-1");
  });

  it("r4-1: Cancel and Unassign answer during a waited agent run and the card shows the run", async () => {
    runs.endOnCancel = true;
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      agentic: {
        start: async () => {
          throw new Error("the flow starts the agent run");
        },
        get: async (runId: string) => runs.get(runId),
        waitForRun: async (runId: string) => runs.waitForRun(runId),
      },
      flow,
    });
    const cancelling = await taskWithAgent({ title: "Waited cancel" });
    const cancelledRoute = routing.route(cancelling.id, {
      target: "agent",
      agentProfileId: agentId,
      wait: true,
    });
    await waitUntil(async () =>
      Boolean((await unit.tasks.get(cancelling.id)).runId)
    );
    const whileWaiting = await unit.tasks.get(cancelling.id);
    expect(whileWaiting.status).toBe("in_progress");
    expect(whileWaiting.runId).toBe("run-1");
    expect(whileWaiting.sessionId).toBe("run-1");
    expect(runs.starts()[0].request?.wait).toBeUndefined();
    const cancelled = await within(
      flow.cancel(cancelling.id, { by: "person" }),
      500,
      "cancel during a waited agent run"
    );
    expect(cancelled.status).toBe("cancelled");
    await within(cancelledRoute, 500, "waited agent route after cancel");

    const unassigning = await taskWithAgent({ title: "Waited unassign" });
    const unassignedRoute = routing.route(unassigning.id, {
      target: "agent",
      agentProfileId: agentId,
      wait: true,
    });
    await waitUntil(async () =>
      Boolean((await unit.tasks.get(unassigning.id)).runId)
    );
    const beforeUnassign = await unit.tasks.get(unassigning.id);
    expect(beforeUnassign.status).toBe("in_progress");
    expect(beforeUnassign.runId).toBe("run-2");
    expect(beforeUnassign.sessionId).toBe("run-2");
    const unassigned = await within(
      routing.unroute(unassigning.id),
      500,
      "unroute during a waited agent run"
    );
    expect(unassigned.status).toBe("todo");
    expect(unassigned.agentProfileId).toBeUndefined();
    expect(unassigned.runId).toBeUndefined();
    await within(unassignedRoute, 500, "waited agent route after unroute");
  });

  it("r4-2: Cancel and Unassign answer during a waited workflow run and the card shows the run", async () => {
    const gates: Array<() => void> = [];
    let workflowRuns = 0;
    const workflowWaits: Array<boolean | undefined> = [];
    const routing = new TaskRoutingService({
      tasks: unit.tasks,
      profiles: {
        runtimeOf: async (id: string) => ({ agentId: id, name: "Worker" }),
      },
      workflows: {
        get: async (id: string) => ({ id, name: "Flow" }),
        run: async (id: string, request: { wait?: boolean }) => {
          workflowWaits.push(request.wait);
          workflowRuns += 1;
          const runId = `wf-run-${workflowRuns}`;
          if (request.wait !== false) {
            await new Promise<void>((resolve) => {
              gates.push(resolve);
            });
          }
          return { id: runId, status: "running", workflowId: id };
        },
        waitForRun: (runId: string) =>
          new Promise((resolve) => {
            gates.push(() => resolve({ id: runId, status: "succeeded" }));
          }),
        getRun: async (runId: string) => ({ id: runId, status: "running" }),
      },
      flow,
    });
    const cancelling = await taskWithAgent({ title: "Waited workflow cancel" });
    const cancelledRoute = routing.route(cancelling.id, {
      target: "workflow",
      workflowId: "wf-1",
      wait: true,
    });
    await waitUntil(async () =>
      Boolean((await unit.tasks.get(cancelling.id)).runId)
    );
    const whileWaiting = await unit.tasks.get(cancelling.id);
    expect(whileWaiting.status).toBe("todo");
    expect(whileWaiting.workflowId).toBe("wf-1");
    expect(whileWaiting.runId).toBe("wf-run-1");
    expect(workflowWaits).toEqual([false]);
    const cancelled = await within(
      flow.cancel(cancelling.id, { by: "person" }),
      500,
      "cancel during a waited workflow run"
    );
    expect(cancelled.status).toBe("cancelled");
    gates.shift()?.();
    await within(cancelledRoute, 500, "waited workflow route after cancel");

    const unassigning = await taskWithAgent({
      title: "Waited workflow unassign",
    });
    const unassignedRoute = routing.route(unassigning.id, {
      target: "workflow",
      workflowId: "wf-1",
      wait: true,
    });
    await waitUntil(async () =>
      Boolean((await unit.tasks.get(unassigning.id)).runId)
    );
    const beforeUnassign = await unit.tasks.get(unassigning.id);
    expect(beforeUnassign.status).toBe("todo");
    expect(beforeUnassign.workflowId).toBe("wf-1");
    expect(beforeUnassign.runId).toBe("wf-run-2");
    expect(workflowWaits).toEqual([false, false]);
    const unassigned = await within(
      routing.unroute(unassigning.id),
      500,
      "unroute during a waited workflow run"
    );
    expect(unassigned.status).toBe("todo");
    expect(unassigned.workflowId).toBeUndefined();
    expect(unassigned.runId).toBeUndefined();
    gates.shift()?.();
    await within(unassignedRoute, 500, "waited workflow route after unroute");
  });

  it(
    "r2-6: fifty tasks of five requesters, starts, ends, cancels and assigns at random with a fixed seed: no run on a closed task, every active run is the one of its task, nothing held at the end",
    async () => {
      runs.endOnCancel = true;
      stop();
      await unit.dispose();
      const requesterCount = 5;
      const taskCount = 50;
      const steps = 40;
      const seedCount = 30;
      let counterState = 1;
      const nextRandom = (): number => {
        counterState = (counterState * 1664525 + 1013904223) >>> 0;
        return counterState / 0x1_0000_0000;
      };
      const activeRunFor = (taskId: string): string | undefined => {
        for (const runId of runs.active) {
          if (runs.viewOf(runId)?.taskId === taskId) return runId;
        }
        return undefined;
      };
      let workflowRuns = 0;

      for (let seed = 1; seed <= seedCount; seed += 1) {
        if (seed > 1) {
          stop();
          await unit.dispose();
        }
        unit = await bootScopingUnit(`harness-task-stress-${seed}`);
        profiles = Service.get<AgentProfileService>("harness-agent-profiles");
        const agent = await profiles.create({
          name: "Worker",
          persona: "Works on tasks.",
          provider: "mock",
          model: "mock-model",
          tools: [],
        });
        agentId = agent.id;
        counterState = seed;
        runs = new FakeRuns();
        runs.endOnCancel = true;
        runs.pause = async () => {
          const ms = Math.floor(nextRandom() * 4);
          if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
        };
        flow = new TaskFlowService();
        stop = flow.initialize({
          tasks: unit.tasks,
          runs: runs as any,
          profiles: {
            getStored: (id: string, ...args: any[]) =>
              (profiles.getStored as any)(id, ...args),
            runtimeForRun: async (id: string, place?: string, ...args: any[]) => {
              const wait = runtimeGate?.(id);
              if (wait) await wait;
              return (profiles.runtimeForRun as any)(id, place, ...args);
            },
          } as any,
          permissions: {
            approveAgentStart: async (
              mode: string | undefined,
              approve?: () => Promise<unknown>
            ) => {
              if ((mode === "auto" || mode === "full") && approve) {
                await approve();
              }
            },
          },
          sessions: { isClosing: () => closing } as any,
        });
        const prefix = `seed-${seed}`;
        const need = await unit.tasks.create({
          title: `${prefix} need`,
          status: "done",
        });
        const seedIds = new Set<string>();
        for (let index = 0; index < taskCount; index += 1) {
          const requester = `${prefix}-req-${index % requesterCount}`;
          const task = await taskWithAgent({
            title: `${prefix} task ${index}`,
          });
          await unit.tasks.settle(task.id, { requesterSessionId: requester });
          await unit.tasks.setDependencies(task.id, [need.id]);
          seedIds.add(task.id);
        }
        const pending: Promise<unknown>[] = [];
        const launch = (work: Promise<unknown>, label: string) => {
          pending.push(within(work.catch(() => undefined), 5000, label));
        };

        for (let step = 0; step < steps; step += 1) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          const all = await unit.tasks.list({});
          const seedTasks = all.filter((task) => seedIds.has(task.id));
          const picked =
            seedTasks[Math.floor(nextRandom() * seedTasks.length)] ??
            seedTasks[0];
          if (!picked) break;
          const roll = nextRandom();
          const active = activeRunFor(picked.id);
          if (
            roll < 0.22 &&
            picked.status !== "done" &&
            picked.status !== "cancelled"
          ) {
            launch(
              flow.cancel(picked.id, { by: "person" }),
              "stress cancel"
            );
          } else if (roll < 0.48 && active) {
            const kind = nextRandom();
            if (kind < 0.35) {
              runs.finish(active, {
                status: "done",
                content: "Completed.\nSTATUS: DONE",
              });
            } else if (kind < 0.55) {
              runs.finish(active, {
                status: "done",
                content: "Stuck.\nSTATUS: BLOCKED - needs input",
              });
            } else if (kind < 0.7) {
              runs.finish(active, {
                status: "done",
                content: "Unsure.\nSTATUS: QUESTION - which way?",
              });
            } else {
              runs.finish(active, { status: "error", error: "boom" });
            }
          } else if (roll < 0.62 && picked.status === "in_review") {
            launch(
              flow.approve(picked.id, { by: "person" }),
              "stress approve"
            );
          } else if (roll < 0.78) {
            const which = nextRandom();
            if (which < 0.4) {
              launch(
                flow.assign(
                  picked.id,
                  { kind: "agent", agentProfileId: agentId },
                  { by: "person" }
                ),
                "stress assign agent"
              );
            } else if (which < 0.7) {
              const runId = `wrun-${seed}-${++workflowRuns}`;
              launch(
                flow.assign(
                  picked.id,
                  {
                    kind: "workflow",
                    workflowId: "wf-stress",
                    start: async () => {
                      if (runs.pause) await runs.pause();
                      return { runId };
                    },
                  },
                  { by: "person" }
                ),
                "stress assign workflow"
              );
            } else {
              launch(
                flow.assign(picked.id, null, { by: "person" }),
                "stress assign null"
              );
            }
          } else if (
            picked.status !== "done" &&
            picked.status !== "cancelled"
          ) {
            launch(
              flow.start(picked.id, { by: "person" }),
              "stress start"
            );
          } else if (active) {
            runs.finish(active, {
              status: "done",
              content: "Completed.\nSTATUS: DONE",
            });
          }
        }

        const results = await Promise.allSettled(pending);
        expect(
          results.filter((entry) => entry.status === "rejected"),
          `a random action hung in seed ${seed}`
        ).toEqual([]);
        await drain();
        const after = (await unit.tasks.list({})).filter((task) =>
          seedIds.has(task.id)
        );
        const byId = new Map(after.map((task) => [task.id, task]));
        for (const runId of runs.active) {
          const taskId = runs.viewOf(runId)?.taskId;
          if (!taskId || !byId.has(taskId)) continue;
          const task = byId.get(taskId)!;
          const detail = `seed ${seed} run ${runId} task ${taskId}`;
          expect(task.runId, detail).toBe(runId);
          expect(task.agentProfileId, `${detail} has an agent`).toBeDefined();
          expect(task.status, detail).not.toBe("done");
          expect(task.status, detail).not.toBe("cancelled");
        }

        await Promise.allSettled(
          after
            .filter(
              (task) =>
                task.status !== "done" && task.status !== "cancelled"
            )
            .map((task) =>
              within(
                flow.cancel(task.id, { by: "person" }).catch(() => undefined),
                5000,
                "stress cleanup cancel"
              )
            )
        );
        await drain();
        const ended = (await unit.tasks.list({})).filter((task) =>
          seedIds.has(task.id)
        );
        for (const task of ended) {
          expect(task.holder, `held task ${task.id} in seed ${seed}`).toBeUndefined();
        }
        const leftover = [...runs.active].filter((runId) => {
          const taskId = runs.viewOf(runId)?.taskId;
          return Boolean(taskId && seedIds.has(taskId));
        });
        expect(leftover, `active runs left in seed ${seed}`).toEqual([]);
      }
    },
    240_000
  );
});

describe("TaskFlowService and budget stops (integration)", () => {
  let unit: ScopingUnit;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agentId: string;
  let stop: () => void;
  let stopNow: BudgetStop | undefined;
  let disposeBudget: () => void;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-flow-budget");
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const agent = await profiles.create({
      name: "Worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    agentId = agent.id;
    runs = new FakeRuns();
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (profiles.runtimeForRun as any)(id, place, ...args),
      } as any,
      permissions: {
        approveAgentStart: async (
          mode: string | undefined,
          approve?: () => Promise<unknown>
        ) => {
          if ((mode === "auto" || mode === "full") && approve) await approve();
        },
      },
      sessions: { isClosing: () => false } as any,
      checks: {
        resolve: async () => ({
          workspaceId: "",
          source: "none",
          setupMinutes: 30,
          checks: [],
        }),
      } as any,
    });
    stopNow = undefined;
    disposeBudget = flow.useBudget(async () => stopNow);
  });

  afterEach(async () => {
    disposeBudget();
    stop();
    await unit.dispose();
  });

  async function drainFlow(): Promise<void> {
    for (let round = 0; round < 40; round += 1) {
      const pending = [...(flow as any).taskQueues.values()] as Promise<void>[];
      const wakes = [...(flow as any).wakeQueues.values()] as Promise<void>[];
      const choosing = (flow as any).choosing as Promise<void>;
      if (!pending.length && !wakes.length) {
        await new Promise((resolve) => setTimeout(resolve, 3));
        if (
          !(flow as any).taskQueues.size &&
          !(flow as any).wakeQueues.size &&
          (flow as any).choosing === choosing
        ) {
          return;
        }
      }
      await Promise.all([...pending, ...wakes, choosing]);
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  it("a stop by the budget counts no failure and wakes nobody", async () => {
    const task = await unit.tasks.create({
      title: "Login",
      status: "todo",
      agentProfileId: agentId,
    });
    await flow.start(task.id, { by: "person" });
    await drainFlow();
    expect(runs.starts()).toHaveLength(1);
    const cap: BudgetStop = {
      cap: "task",
      name: "Login",
      spent: 1.2,
      limit: 1,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
      ask: false,
    };
    const stopped = await flow.stopped(task.id, cap);
    await drainFlow();
    expect(stopped.status).toBe("blocked");
    expect(stopped.waiting).toEqual({
      on: "budget",
      who: "person",
      why: budgetText(cap),
    });
    expect(stopped.holder).toBeUndefined();
    expect(stopped.attempts ?? 0).toBe(0);
    const rows = await unit.tasks.wholeThread(task.id);
    const statusRows = rows.filter((row) => row.kind === "status");
    expect(statusRows).toHaveLength(1);
    expect(statusRows[0]).toMatchObject({
      author: "program",
      text: budgetText(cap),
    });
    expect(statusRows[0].facts?.step).toBeUndefined();
    expect(rows.some((row) => row.kind === "notice")).toBe(false);

    runs.finish("run-1", {
      status: "error",
      error: budgetReachedText(cap),
    });
    await drainFlow();
    expect(runs.starts()).toHaveLength(1);
    expect(runs.continues()).toHaveLength(0);
    expect(runs.cancels()).toHaveLength(0);
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("blocked");
    expect(after.waiting?.on).toBe("budget");
    expect(after.attempts ?? 0).toBe(0);
    expect(after.holder).toBeUndefined();
  });

  it("a review that was stopped goes on from the checks", async () => {
    const task = await unit.tasks.create({
      title: "Code review",
      status: "todo",
      kind: "code",
      agentProfileId: agentId,
    });
    await flow.start(task.id, { by: "person" });
    await drainFlow();
    expect(runs.starts()).toHaveLength(1);
    await unit.tasks.settle(task.id, {
      status: "in_review",
      holder: "review-1",
      waiting: { on: "reviewer", who: "agent", why: "Reviewing" },
    });
    const cap: BudgetStop = {
      cap: "company",
      spent: 10,
      limit: 10,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
      ask: false,
    };
    const stopped = await flow.stopped(task.id, cap);
    await drainFlow();
    expect(stopped.status).toBe("blocked");
    expect(stopped.waiting?.on).toBe("budget");
    const rows = await unit.tasks.wholeThread(task.id);
    const last = rows[rows.length - 1];
    expect(last.kind).toBe("status");
    expect(last.facts).toEqual({ step: "checks" });

    stopNow = cap;
    const refused = await rejection(flow.retry(task.id, { by: "person" }));
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain(budgetReachedText(cap));
    expect((await unit.tasks.get(task.id)).status).toBe("blocked");

    stopNow = undefined;
    await flow.retry(task.id, { by: "person" });
    await drainFlow();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_review");
    expect(after.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    expect(after.holder).toBeUndefined();
    expect(runs.continues()).toHaveLength(0);
    expect(runs.starts()).toHaveLength(1);
  });
});
