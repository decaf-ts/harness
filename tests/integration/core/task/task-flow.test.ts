import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskRoutingService } from "../../../../src/backend/core/task/TaskRoutingService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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

  async start(request: Record<string, any>, ..._args: any[]) {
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
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>, ..._args: any[]) {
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
    this.calls.push({ kind: "cancel", runId, reason });
    if (this.endOnCancel) {
      this.active.delete(runId);
      if (this.views.has(runId)) this.finish(runId, { status: "cancelled" });
    }
    return { runId, cancelled: true };
  }

  async get(runId: string) {
    return this.views.get(runId)!;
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
    const thread = await unit.tasks.thread(task.id);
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
      (await unit.tasks.thread(task.id)).filter((row) => row.kind === "report")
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
      (await unit.tasks.thread(review.id)).filter((row) => row.kind === "report")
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
        (await unit.tasks.thread(task.id)).filter((row) => row.kind === "report")
          .length === 1
    );
    runs.deliver(first);
    await drain();
    expect(
      (await unit.tasks.thread(task.id)).filter((row) => row.kind === "report")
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
    const rows = (await unit.tasks.thread(task.id)).filter(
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
    expect(runs.cancels().map((call) => call.runId)).toContain("old-wf-run");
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
        (await unit.tasks.thread(task.id)).some((row) => row.id === "report-run-1-1")
    );
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.runId).toBe("run-1");
    const report = (await unit.tasks.thread(task.id)).find(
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
    expect((await unit.tasks.thread(backlogged.id)).some((row) => row.kind === "warning")).toBe(true);

    const card = await taskWithAgent({ title: "Person card" });
    const failure = new Error("provider down");
    runs.failStart = failure;
    const error = await rejection(flow.start(card.id, { by: "person" }));
    expect(error).toBe(failure);
    const stored = await unit.tasks.get(card.id);
    expect(stored.status).toBe("todo");
    expect(stored.holder).toBeUndefined();
    expect((await unit.tasks.thread(card.id)).some((row) => row.kind === "warning")).toBe(true);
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

  it("1: approving one task while another is cancelled does not stop the flow", async () => {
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
    const settled = await within(
      Promise.allSettled([
        flow.approve(need.id, { by: "person" }),
        flow.cancel(dependent.id, { by: "person" }),
        flow.approve(other.id, { by: "person" }),
      ]),
      5000,
      "approve and cancel flow"
    );
    expect(settled.every((entry) => entry.status === "fulfilled")).toBe(true);
    await drain();
    await within(
      flow.approve(
        (await unit.tasks.create({ title: "Later", status: "in_review" })).id,
        { by: "person" }
      ),
      5000,
      "later approve"
    );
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
      (await unit.tasks.thread(task.id)).some(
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
    const report = (await unit.tasks.thread(task.id)).find(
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
    expect(afterRefusal.agentProfileId).toBe(secondAgent.id);
    expect(afterRefusal.runId).toBeUndefined();
    expect(afterRefusal.sessionId).toBeUndefined();
    await unit.tasks.transition(need.id, "done");
    const retried = await flow.retry(task.id, { by: "person" });
    expect(runs.continues()).toHaveLength(0);
    expect(runs.starts()).toHaveLength(2);
    expect(runs.starts()[1].request?.rootAgentId).toBe(secondAgent.id);
    expect(retried.status).toBe("in_progress");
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
      (await unit.tasks.thread(toTodo.id)).filter((row) => row.kind === "report")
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

  it(
    "fifty tasks of five requesters, starts, ends and cancels at random with a fixed seed: never more than three running for one requester, no run on a closed task, nothing held at the end",
    async () => {
      runs.endOnCancel = true;
      stop();
      await unit.dispose();
      const requesterCount = 5;
      const taskCount = 50;
      const steps = 40;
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

      for (let seed = 1; seed <= 20; seed += 1) {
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
        runs = new FakeRuns();
        runs.endOnCancel = true;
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
        counterState = seed;
        const prefix = `seed-${seed}`;
        const need = await unit.tasks.create({
          title: `${prefix} need`,
          status: "done",
        });
        const created: TaskView[] = [];
        for (let index = 0; index < taskCount; index += 1) {
          const requester = `${prefix}-req-${index % requesterCount}`;
          const task = await taskWithAgent({
            title: `${prefix} task ${index}`,
          });
          await unit.tasks.settle(task.id, { requesterSessionId: requester });
          await unit.tasks.setDependencies(task.id, [need.id]);
          created.push({ ...task, requesterSessionId: requester });
        }
        const seedIds = new Set(created.map((task) => task.id));
        const requesterOf = new Map(
          created.map((task) => [task.id, task.requesterSessionId ?? ""])
        );

        for (let step = 0; step < steps; step += 1) {
          const all = await unit.tasks.list({});
          const seedTasks = all.filter((task) => seedIds.has(task.id));
          const running = new Map<string, number>();
          for (const task of seedTasks) {
            if (task.status !== "in_progress" && !task.holder) continue;
            const requester = requesterOf.get(task.id) ?? "";
            running.set(requester, (running.get(requester) ?? 0) + 1);
          }
          const picked =
            seedTasks[Math.floor(nextRandom() * seedTasks.length)] ??
            seedTasks[0];
          if (!picked) break;
          const roll = nextRandom();
          const active = activeRunFor(picked.id);
          if (roll < 0.3 && picked.status !== "done" && picked.status !== "cancelled") {
            await within(
              flow.cancel(picked.id, { by: "person" }).catch(() => undefined),
              5000,
              "stress cancel"
            );
          } else if (roll < 0.55 && active) {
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
          } else if (roll < 0.75 && picked.status === "in_review") {
            await within(
              flow.approve(picked.id, { by: "person" }).catch(() => undefined),
              5000,
              "stress approve"
            );
          } else if (
            !picked.holder &&
            picked.status !== "done" &&
            picked.status !== "cancelled" &&
            picked.status !== "in_progress" &&
            (running.get(requesterOf.get(picked.id) ?? "") ?? 0) < 3
          ) {
            await within(
              flow.start(picked.id, { by: "person" }).catch(() => undefined),
              5000,
              "stress start"
            );
          } else if (active) {
            runs.finish(active, {
              status: "done",
              content: "Completed.\nSTATUS: DONE",
            });
          }
          await drain();
          const after = await unit.tasks.list({});
          const afterSeed = after.filter((task) => seedIds.has(task.id));
          const counts = new Map<string, number>();
          for (const task of afterSeed) {
            if (task.status !== "in_progress" && !task.holder) continue;
            const requester = requesterOf.get(task.id) ?? "";
            counts.set(requester, (counts.get(requester) ?? 0) + 1);
          }
          for (const count of counts.values()) {
            expect(count).toBeLessThanOrEqual(3);
          }
          const byId = new Map(after.map((task) => [task.id, task]));
          for (const runId of runs.active) {
            const taskId = runs.viewOf(runId)?.taskId;
            if (!taskId) continue;
            const task = byId.get(taskId);
            if (!task) continue;
            const detail = `seed ${seed} step ${step} run ${runId} task ${taskId}`;
            expect(task.status, detail).not.toBe("done");
            expect(task.status, detail).not.toBe("cancelled");
          }
        }

        await Promise.allSettled(
          (
            await unit.tasks.list({})
          )
            .filter(
              (task) =>
                seedIds.has(task.id) &&
                task.status !== "done" &&
                task.status !== "cancelled"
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
    120_000
  );
});
