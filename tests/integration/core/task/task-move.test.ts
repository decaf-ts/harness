import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

class FakeRuns {
  calls: Array<{ kind: "start" | "continue" | "cancel"; runId?: string; taskId?: string; prompt?: string }> = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: SessionLogService) {}

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, taskId: request.taskId, prompt: request.prompt });
    await this.sessions.createSession({
      sessionId: runId,
      title: `Run ${runId}`,
      model: "mock-model",
      agentProfileId: request.rootAgentId,
      ...(request.taskId ? { taskId: request.taskId } : {}),
      ...(request.parentSessionId
        ? { parentSessionId: request.parentSessionId, origin: "agentic" }
        : {}),
    });
    await this.sessions.append(runId, "user/message", {
      id: request.messageId ?? `user-${runId}`,
      role: "user",
      content: String(request.prompt ?? ""),
    });
    const view: AgenticRunView = {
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
      ...(request.taskId ? { taskId: request.taskId } : {}),
      turn: 1,
    };
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>) {
    const current = this.views.get(runId)!;
    this.calls.push({ kind: "continue", runId, taskId: current.taskId, prompt: input.prompt });
    await this.sessions.append(runId, "user/message", {
      id: input.messageId,
      role: "user",
      content: input.prompt,
      ...(input.source ? { source: input.source } : {}),
    });
    const next: AgenticRunView = {
      ...current,
      turn: current.turn + 1,
      status: "running",
      content: undefined,
      error: undefined,
    };
    this.views.set(runId, next);
    return next;
  }

  async cancel(runId: string) {
    const current = this.views.get(runId);
    const active = current?.status === "running";
    this.calls.push({ kind: "cancel", runId, taskId: current?.taskId });
    if (current) this.views.set(runId, { ...current, status: "cancelled" });
    return { runId, cancelled: active };
  }

  async get(runId: string) {
    const view = this.views.get(runId);
    if (!view) throw new Error(`unknown run ${runId}`);
    return view;
  }

  onRunEnd(listener: (view: AgenticRunView) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  finish(runId: string, patch: Partial<AgenticRunView>) {
    const current = this.views.get(runId)!;
    const view = { ...current, ...patch } as AgenticRunView;
    this.views.set(runId, view);
    for (const listener of [...this.listeners]) listener(view);
    return view;
  }

  starts(): Array<{ runId?: string; taskId?: string }> {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues(): Array<{ runId?: string; prompt?: string }> {
    return this.calls.filter((call) => call.kind === "continue");
  }
}

class FakeAgents {
  calls: Array<{ sessionId: string; content: string; id?: string }> = [];

  constructor(private readonly sessions: SessionLogService) {}

  async runTurn(
    sessionId: string,
    input: string | { content: string; id?: string; message?: Record<string, any> },
    options: { onInputCommitted?: () => void } = {}
  ) {
    const content = typeof input === "string" ? input : input.content;
    const id = typeof input === "string" ? undefined : input.id;
    this.calls.push({ sessionId, content, id });
    if (this.sessions.isClosing()) return { cancelled: true };
    await this.sessions.append(sessionId, "user/message", {
      id: id ?? `user-${this.calls.length}`,
      role: "user",
      content,
    });
    options.onInputCommitted?.();
    return { cancelled: false };
  }

  forSession(sessionId: string): Array<{ sessionId: string; content: string; id?: string }> {
    return this.calls.filter((call) => call.sessionId === sessionId);
  }
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function drain(service: TaskFlowService, rounds = 160): Promise<void> {
  let quiet = 0;
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    const queues = service as unknown as {
      taskQueues: Map<string, Promise<void>>;
      wakeQueues: Map<string, Promise<void>>;
      choosing: Promise<void>;
    };
    await Promise.allSettled([
      ...queues.taskQueues.values(),
      ...queues.wakeQueues.values(),
      queues.choosing,
    ]);
    await new Promise((resolve) => setImmediate(resolve));
    if (queues.taskQueues.size === 0 && queues.wakeQueues.size === 0) {
      quiet += 1;
      if (quiet >= 3) return;
    } else {
      quiet = 0;
    }
  }
  throw new Error("the flow never settled");
}

describe("TaskFlowService.moveUnder over RAM", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let stop: () => void;
  let lead: any;
  let worker: any;
  let helper: any;
  let teamId: string;
  let workspaceId: string;

  async function newProfile(name: string) {
    return profiles.create({
      name,
      description: `${name} description`,
      persona: `You are ${name}.`,
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-move");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    bus = Service.get<EventBus>("harness-event-bus");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    lead = await newProfile("Lead Agent");
    worker = await newProfile("Worker One");
    helper = await newProfile("Helper One");
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    const created = await hierarchies.create({
      name: "Team Move",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        { agentProfileId: helper.id, parentAgentProfileId: worker.id },
      ],
    });
    teamId = created.id;
    workspaceId = await unit.newWorkspace("Move workspace");
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      bus,
    });
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  it("a task that did not begin goes under another, and its result wakes that one", async () => {
    const session = await sessions.createSession({
      title: "Lead conversation",
      model: "mock-model",
      workspaceId,
      agentProfileId: lead.id,
      orchestration: { teamId, worktrees: true },
      status: "active",
    });
    const answer = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main request", description: "The request" },
        tasks: [
          { key: "a", title: "Parent work", description: "Do parent", agent: "worker-one" },
          { key: "g", title: "Gate work", description: "Do gate", agent: "worker-one" },
          {
            key: "b",
            title: "Child work",
            description: "Do child",
            agent: "helper-one",
            needs: ["g"],
          },
        ],
      }
    );
    await drain(flow);
    const parentTask = await unit.tasks.get(answer.tasks[0].id);
    const gateTask = await unit.tasks.get(answer.tasks[1].id);
    const childTask = await unit.tasks.get(answer.tasks[2].id);
    expect(parentTask.status).toBe("in_progress");
    expect(parentTask.runId).toBeTruthy();
    expect(parentTask.sessionId).toBeTruthy();
    expect(gateTask.status).toBe("in_progress");
    expect(childTask.status).toBe("todo");
    expect(childTask.runId).toBeFalsy();

    const parents = await flow.parentsOf(childTask.id);
    expect(parents.map((entry) => entry.id)).toEqual([parentTask.id]);
    expect(parents.some((entry) => entry.id === "")).toBe(false);

    const moved = await flow.moveUnder(childTask.id, parentTask.id, {
      by: "person",
      revision: childTask.revision,
    });
    await drain(flow);
    expect(moved.parentId).toBe(parentTask.id);
    expect(moved.requesterSessionId).toBe(parentTask.sessionId);
    const thread = await unit.tasks.wholeThread(childTask.id);
    const row = thread.find(
      (entry) => entry.kind === "status" && entry.facts?.step === "parent"
    );
    expect(row?.text).toBe('Moved under "Parent work"');

    runs.finish(gateTask.runId!, {
      status: "done",
      content: "Done\nSTATUS: DONE",
    });
    await drain(flow);
    const childStarted = await unit.tasks.get(childTask.id);
    expect(childStarted.status).toBe("in_progress");
    expect(childStarted.runId).toBeTruthy();
    expect(runs.starts().some((call) => call.taskId === childTask.id)).toBe(true);

    runs.finish(childStarted.runId!, {
      status: "done",
      content: "Child done\nSTATUS: DONE",
    });
    await drain(flow);
    const childDone = await unit.tasks.get(childTask.id);
    expect(childDone.status).toBe("done");
    expect(runs.continues().some((call) => call.runId === parentTask.runId)).toBe(false);

    runs.finish(parentTask.runId!, {
      status: "done",
      content: "Waiting for the result\nSTATUS: BLOCKED - waiting on the child",
    });
    await drain(flow);
    const woke = runs
      .continues()
      .filter((call) => call.runId === parentTask.runId);
    expect(woke).toHaveLength(1);
    expect(woke[0].prompt).toContain(`- Child work [${childTask.id}]: DONE`);
  });

  it("one that begins meanwhile is not moved", async () => {
    const parent = await unit.tasks.create({ title: "Target card" });
    const task = await unit.tasks.create({ title: "Free card" });
    const original = unit.tasks.get.bind(unit.tasks);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let hit!: () => void;
    const reading = new Promise<void>((resolve) => {
      hit = resolve;
    });
    let armed = true;
    unit.tasks.get = (async (id: string, ...rest: any[]) => {
      const result = await original(id, ...rest);
      if (armed && id === task.id) {
        armed = false;
        hit();
        await gate;
        return result;
      }
      return result;
    }) as typeof unit.tasks.get;
    try {
      const moving = flow.moveUnder(task.id, parent.id, {
        by: "person",
        revision: task.revision,
      });
      await reading;
      const claimed = await unit.tasks.claim(task.id, {
        holder: "agent-x",
        from: ["todo", "backlog"],
      });
      release();
      const error = await rejection(moving);
      expect(error).toBeInstanceOf(TaskTransitionError);
      expect(error.code).toBe(409);
      const after = await unit.tasks.get(task.id);
      expect(after.parentId).toBeUndefined();
      expect(after.holder).toBe("agent-x");
      expect(after.revision).toBe(claimed.revision);
      const again = await rejection(
        flow.moveUnder(task.id, parent.id, {
          by: "person",
          revision: after.revision,
        })
      );
      expect(again).toBeInstanceOf(TaskTransitionError);
      expect(again.message).toContain(
        "It already began: its branch comes from the task above it now"
      );
      expect((await unit.tasks.get(task.id)).parentId).toBeUndefined();
    } finally {
      unit.tasks.get = original as typeof unit.tasks.get;
    }
  });

  it("two moves at once: one is stored, the other gets 409", async () => {
    const parentOne = await unit.tasks.create({ title: "Parent one" });
    const parentTwo = await unit.tasks.create({ title: "Parent two" });
    const task = await unit.tasks.create({ title: "Card" });
    const results = await Promise.allSettled([
      flow.moveUnder(task.id, parentOne.id, { by: "person", revision: task.revision }),
      flow.moveUnder(task.id, parentTwo.id, { by: "person", revision: task.revision }),
    ]);
    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected"
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(TaskTransitionError);
    expect(rejected[0].reason.code).toBe(409);
    const stored = await unit.tasks.get(task.id);
    const winner =
      (results[0] as PromiseFulfilledResult<any>).status === "fulfilled"
        ? parentOne
        : parentTwo;
    expect(stored.parentId).toBe(winner.id);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.filter(
        (entry) => entry.kind === "status" && entry.facts?.step === "parent"
      )
    ).toHaveLength(1);
  });

  it("the task above of before, with nothing left, ends", async () => {
    const leadSession = await sessions.createSession({
      title: "Plain lead",
      model: "mock-model",
      workspaceId,
    });
    const main = await unit.tasks.create({ title: "Old above", status: "in_progress" });
    await unit.tasks.settle(main.id, { sessionId: leadSession.sessionId });
    const doneChild = await unit.tasks.create({
      title: "Already done",
      parentId: main.id,
      status: "done",
    });
    const moving = await unit.tasks.create({
      title: "Last open",
      parentId: main.id,
      status: "todo",
    });
    await sessions.append(leadSession.sessionId, "assistant/message", {
      message: { id: "assistant-turn-1", role: "assistant", content: "Everything is done" },
      turnId: "turn-1",
    });
    await sessions.append(leadSession.sessionId, "turn/end", {
      turnId: "turn-1",
      status: "done",
      steps: 1,
      finishReason: "stop",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    });
    await bus.dispatch(SESSION_LIVE_CHANNEL, { sessionId: leadSession.sessionId });

    const moved = await flow.moveUnder(moving.id, null, {
      by: "person",
      revision: moving.revision,
    });
    await drain(flow);
    expect(moved.parentId).toBeUndefined();
    const thread = await unit.tasks.wholeThread(moving.id);
    const row = thread.find(
      (entry) => entry.kind === "status" && entry.facts?.step === "parent"
    );
    expect(row?.text).toBe("Moved to the top");

    const after = await unit.tasks.get(main.id);
    expect(after.status).toBe("in_review");
    expect(after.waiting?.on).toBe("person");
    const mainThread = await unit.tasks.wholeThread(main.id);
    const report = mainThread.find((entry) => entry.id === "report-turn-1");
    expect(report?.kind).toBe("report");
    expect(report?.text).toBe("Everything is done");
    expect((await unit.tasks.get(doneChild.id)).status).toBe("done");
  });
});
