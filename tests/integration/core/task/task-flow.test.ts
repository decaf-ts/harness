import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskRoutingService } from "../../../../src/backend/core/task/TaskRoutingService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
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
  endInsideStart?: (view: AgenticRunView) => Partial<AgenticRunView> | undefined;

  async start(request: Record<string, any>, ..._args: any[]) {
    if (this.failStart) throw this.failStart;
    const runId = `run-${++this.counter}`;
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
    if (request.approve) await request.approve();
    if (this.endInsideStart) {
      const patch = this.endInsideStart(view);
      if (patch) this.finish(runId, patch);
    }
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>, ..._args: any[]) {
    this.calls.push({ kind: "continue", runId, input });
    const current = this.views.get(runId)!;
    const next: AgenticRunView = {
      ...current,
      turn: current.turn + 1,
      status: "running",
      content: undefined,
    };
    this.views.set(runId, next);
    return next;
  }

  async cancel(runId: string, reason?: string, ..._args: any[]) {
    this.calls.push({ kind: "cancel", runId, reason });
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

describe("TaskFlowService over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let profiles: AgentProfileService;
  let agentId: string;
  let closing = false;
  let stop: () => void;

  beforeEach(async () => {
    closing = false;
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
      profiles,
      sessions: { isClosing: () => closing } as any,
    });
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  async function drain(): Promise<void> {
    for (let round = 0; round < 30; round += 1) {
      const maps = [(flow as any).taskQueues, (flow as any).nextQueues] as Map<
        string,
        Promise<void>
      >[];
      const pending = [...maps[0].values(), ...maps[1].values()];
      if (!pending.length) {
        await new Promise((resolve) => setTimeout(resolve, 1));
        const still = [...maps[0].values(), ...maps[1].values()];
        if (!still.length) return;
      }
      await Promise.all(pending);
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
});
