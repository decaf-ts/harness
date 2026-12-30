import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import { waitingRows } from "../../../../src/backend/core/task/wake";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface RunCall {
  kind: "start" | "continue" | "cancel";
  runId?: string;
  taskId?: string;
  request?: Record<string, any>;
  input?: Record<string, any>;
  reason?: string;
}

class FakeSessions {
  private readonly sessions = new Map<string, Record<string, any>>();
  private readonly events = new Map<
    string,
    Array<{ type: string; payload: Record<string, any> }>
  >();
  turnRunning = new Set<string>();
  closing = false;

  async createSession(session: Record<string, any>) {
    this.sessions.set(session.sessionId, { ...session });
    return session;
  }

  async getSession(id: string) {
    const session = this.sessions.get(id);
    if (!session) {
      throw new SessionNotFoundError(`Session "${id}" was not found`);
    }
    return session;
  }

  async listSessions() {
    return [...this.sessions.values()];
  }

  async history(id: string) {
    if (!this.sessions.has(id)) {
      throw new SessionNotFoundError(`Session "${id}" was not found`);
    }
    return (this.events.get(id) ?? []).map((event, seq) => ({
      id: `${id}:${seq}`,
      sessionId: id,
      seq,
      type: event.type,
      payload: event.payload,
      ts: Date.now(),
    }));
  }

  async append(id: string, type: string, payload: Record<string, any>) {
    if (!this.sessions.has(id)) {
      throw new SessionNotFoundError(`Session "${id}" was not found`);
    }
    const list = this.events.get(id) ?? [];
    list.push({ type, payload });
    this.events.set(id, list);
    return { type, payload };
  }

  isTurnRunning = (id: string): boolean => this.turnRunning.has(id);
  isClosing = (): boolean => this.closing;
  isDeleting = (): boolean => false;
  cancelRunningTurns = (): void => undefined;
}

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>) {
    const runId =
      request.role === "review" ? `review-${++this.counter}` : `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, taskId: request.taskId, request });
    await this.sessions.createSession({
      sessionId: runId,
      title: String(request.label ?? runId),
      model: "mock-model",
      agentProfileId: request.rootAgentId,
      ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}),
      ...(request.taskId ? { taskId: request.taskId, origin: "agentic" } : {}),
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
      ...(request.role ? { role: request.role } : {}),
      turn: 1,
    };
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>) {
    const current = this.views.get(runId);
    if (!current) throw new Error(`unknown run ${runId}`);
    this.calls.push({ kind: "continue", runId, taskId: current.taskId, input });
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

  async cancel(runId: string, reason?: string) {
    const current = this.views.get(runId);
    const active = current?.status === "running";
    this.calls.push({ kind: "cancel", runId, reason, taskId: current?.taskId });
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

  starts(): RunCall[] {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues(): RunCall[] {
    return this.calls.filter((call) => call.kind === "continue");
  }

  reviews(taskId?: string): RunCall[] {
    return this.starts().filter(
      (call) =>
        call.request?.role === "review" &&
        (taskId === undefined || call.taskId === taskId)
    );
  }
}

class FakeAgents {
  turns: Array<{ sessionId: string; content: string; id: string }> = [];

  constructor(private readonly sessions: FakeSessions) {}

  async runTurn(
    sessionId: string,
    input: { content: string; id: string; message?: Record<string, any> },
    options: {
      inputGuard?: () => Promise<boolean>;
      onInputCommitted?: () => void;
    } = {}
  ) {
    if (options.inputGuard && !(await options.inputGuard())) {
      throw new Error("refused");
    }
    this.turns.push({ sessionId, content: input.content, id: input.id });
    await this.sessions.append(sessionId, "user/message", {
      id: input.id,
      role: "user",
      content: input.content,
    });
    await this.sessions.append(sessionId, "turn/start", { inputId: input.id });
    options.onInputCommitted?.();
    return {};
  }
}

class FakeConsults {
  spawns = 0;
  async spawn() {
    this.spawns += 1;
    return { childSessionId: "child", depth: 1, label: "Consult" };
  }
  async cancel() {
    return { runId: "child", cancelled: true };
  }
  isActive() {
    return false;
  }
}

class FakeDelivery implements TaskDelivery {
  private counter = 0;
  async present(): Promise<boolean> {
    return true;
  }
  async head(): Promise<string> {
    return "head-1";
  }
  async summary() {
    return { commits: 1, files: [{ path: "a.txt", added: 1, removed: 0 }] };
  }
  async available() {
    return { ok: true, branch: "main" };
  }
  async open(request: { taskId: string; workspaceId: string; from?: string }) {
    this.counter += 1;
    return {
      path: `/wt/${request.taskId}-${this.counter}`,
      branch: `wt/task-${request.taskId.slice(0, 8)}-${this.counter}`,
      base: request.from ?? "main",
      baseCommit: `base-${this.counter}`,
      workspaceId: `wt-ws-${this.counter}`,
    };
  }
  async start(worktree: { branch: string }): Promise<string> {
    return `start-${worktree.branch}`;
  }
  async commitAll() {
    return { committed: false };
  }
  async snapshot(): Promise<string> {
    return `tree-${this.counter}`;
  }
  async changes() {
    return {
      patch: "diff --git a/a.txt b/a.txt\n+a\n",
      stat: "1 file changed",
      files: ["a.txt"],
      empty: false,
      bytes: 34,
    };
  }
  async merge() {
    return { ok: true as const, commit: "merge-1" };
  }
  async close() {
    return { removed: true };
  }
}

async function drain(flow: TaskFlowService, rounds = 120): Promise<void> {
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    const queues = flow as unknown as {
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
      return;
    }
  }
}

describe("TaskFlowService pause (door 2) over RAM", () => {
  let unit: ScopingUnit;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let sessions: FakeSessions;
  let agents: FakeAgents;
  let consults: FakeConsults;
  let delivery: FakeDelivery;
  let stop: () => void;
  let disposeDelivery: () => void;
  let lead: any;
  let worker: any;
  let reviewer: any;
  let teamId: string;
  let workspaceId: string;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-paused");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const make = (name: string) =>
      profiles.create({
        name,
        persona: `You are ${name}.`,
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
    lead = await make("Lead One");
    worker = await make("Worker One");
    reviewer = await make("Reviewer One");
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    const team = await hierarchies.create({
      name: "Pause Team",
      rootAgentId: lead.id,
      reviewerAgentId: reviewer.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
    });
    teamId = team.id;
    workspaceId = await unit.newWorkspace("Pause workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    consults = new FakeConsults();
    delivery = new FakeDelivery();
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions: sessions as any,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      consults: consults as any,
    });
    disposeDelivery = flow.useDelivery(delivery);
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
  });

  afterEach(async () => {
    disposeDelivery();
    stop();
    await unit.dispose();
  });

  async function leadSession() {
    const sessionId = `lead-${Math.random().toString(36).slice(2, 8)}`;
    await sessions.createSession({
      sessionId,
      title: "Lead chat",
      model: "mock-model",
      agentProfileId: lead.id,
      workspaceId,
      orchestration: { teamId, worktrees: true },
      status: "active",
    });
    return sessionId;
  }

  async function createTask(fields: Record<string, any>) {
    const {
      teamId: team,
      sessionId,
      requesterSessionId,
      worktrees,
      runId,
      holder,
      waiting,
      notice,
      ...rest
    } = fields;
    const created = await unit.tasks.create({ title: "Task", ...rest });
    const patch: Record<string, any> = {};
    if (team !== undefined) patch.teamId = team;
    if (sessionId !== undefined) patch.sessionId = sessionId;
    if (requesterSessionId !== undefined) {
      patch.requesterSessionId = requesterSessionId;
    }
    if (worktrees !== undefined) patch.worktrees = worktrees;
    if (Object.keys(patch).length) {
      await unit.tasks.settle(created.id, patch as any);
    }
    if (runId !== undefined) {
      await unit.tasks.setRoute(created.id, { runId }, undefined as any);
    }
    const extra: Record<string, any> = {};
    if (holder !== undefined) extra.holder = holder;
    if (waiting !== undefined) extra.waiting = waiting;
    if (notice !== undefined) extra.notice = notice;
    if (Object.keys(extra).length) {
      await unit.tasks.settle(created.id, extra as any);
    }
    return unit.tasks.get(created.id);
  }

  async function seedRun(runId: string, taskId: string, agentId: string) {
    await sessions.createSession({
      sessionId: runId,
      title: `Run ${runId}`,
      model: "mock-model",
      agentProfileId: agentId,
      taskId,
      origin: "agentic",
      status: "active",
    });
    runs.views.set(runId, {
      runId,
      rootSessionId: runId,
      rootAgentId: agentId,
      status: "cancelled",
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
      taskId,
      turn: 1,
    });
  }

  const callsMade = () =>
    runs.starts().length + runs.continues().length + consults.spawns + agents.turns.length;

  describe("starts nothing while paused", () => {
    beforeEach(async () => {
      await profiles.pause(worker.id, "rest");
      await profiles.pause(lead.id, "lead rest");
    });

    it("a ready task", async () => {
      const task = await createTask({
        title: "Ready",
        status: "todo",
        agentProfileId: worker.id,
        requesterSessionId: "requester",
      });
      await flow.startReady();
      await drain(flow);
      expect(callsMade()).toBe(0);
      const fresh = await unit.tasks.get(task.id);
      expect(fresh.status).toBe("todo");
      expect(fresh.waiting).toEqual({
        on: "paused",
        who: worker.id,
        why: "Worker One is paused: rest",
      });
    });

    it("a retry", async () => {
      const task = await createTask({
        title: "Retry",
        status: "blocked",
        agentProfileId: worker.id,
      });
      await flow.retry(task.id, { by: "program" });
      await drain(flow);
      expect(callsMade()).toBe(0);
      const fresh = await unit.tasks.get(task.id);
      expect(fresh.waiting?.on).toBe("paused");
    });

    it("a continuation after a failure", async () => {
      await profiles.resume(worker.id);
      const task = await createTask({
        title: "Fails",
        status: "todo",
        agentProfileId: worker.id,
      });
      await flow.start(task.id, { by: "person" });
      await profiles.pause(worker.id, "rest");
      runs.finish("run-1", { status: "error", error: "boom" });
      await drain(flow);
      expect(runs.continues()).toHaveLength(0);
      const fresh = await unit.tasks.get(task.id);
      expect(fresh.status).toBe("blocked");
      expect(fresh.waiting?.on).toBe("paused");
      const thread = await unit.tasks.wholeThread(task.id);
      expect(thread.some((row) => row.id.startsWith("kept-"))).toBe(true);
    });

    it("a wake of an agent", async () => {
      const sessionId = "task-conv";
      const above = await createTask({
        title: "Above",
        status: "in_progress",
        agentProfileId: worker.id,
        sessionId,
        runId: "run-old",
        holder: "flow-old",
      });
      await sessions.createSession({
        sessionId,
        title: "Task conversation",
        model: "mock-model",
        agentProfileId: worker.id,
        taskId: above.id,
        status: "active",
      });
      await createTask({
        title: "Ended child",
        status: "done",
        agentProfileId: worker.id,
        requesterSessionId: sessionId,
        notice: "due",
      });
      await flow.wake(sessionId);
      await drain(flow);
      expect(callsMade()).toBe(0);
      const fresh = await unit.tasks.get(above.id);
      expect(fresh.waiting?.on).toBe("paused");
      expect(fresh.status).toBe("blocked");
    });

    it("a wake of a lead", async () => {
      const sessionId = await leadSession();
      const main = await createTask({
        title: "Lead work",
        status: "in_progress",
        kind: "work",
        agentProfileId: lead.id,
        teamId,
        sessionId,
      });
      const due = await createTask({
        title: "Ended",
        status: "done",
        agentProfileId: worker.id,
        teamId,
        requesterSessionId: sessionId,
        notice: "due",
      });
      await flow.wake(sessionId);
      await drain(flow);
      expect(callsMade()).toBe(0);
      expect((await unit.tasks.get(main.id)).waiting).toBeUndefined();
      expect((await unit.tasks.get(due.id)).notice).toBe("due");
    });

    it("a review", async () => {
      await profiles.resume(worker.id);
      await profiles.pause(reviewer.id, "rest");
      const sessionId = await leadSession();
      const main = await createTask({
        title: "Parent",
        status: "done",
        kind: "code",
        teamId,
        workspaceId,
        agentProfileId: lead.id,
        sessionId,
      });
      const task = await createTask({
        title: "Code",
        status: "todo",
        kind: "code",
        teamId,
        workspaceId,
        worktrees: true,
        parentId: main.id,
        agentProfileId: worker.id,
        requesterSessionId: sessionId,
      });
      await flow.start(task.id, { by: "person" });
      await drain(flow);
      const started = runs.starts().find((call) => call.taskId === task.id);
      expect(started).toBeTruthy();
      runs.finish(started!.runId!, { status: "done", content: "Done.\nSTATUS: DONE" });
      await drain(flow);
      expect(runs.reviews(task.id)).toHaveLength(0);
      const fresh = await unit.tasks.get(task.id);
      expect(fresh.status).toBe("in_review");
      expect(fresh.holder).toBeUndefined();
      expect(fresh.waiting).toEqual({
        on: "paused",
        who: reviewer.id,
        why: "Reviewer One is paused: rest",
      });
      expect(fresh.rounds ?? 0).toBe(0);
    });

    it("a call from a conversation", async () => {
      const error = await flow
        .consult({
          parentSessionId: "conv",
          prompt: "help",
          agentProfileId: worker.id,
        })
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(TaskTransitionError);
      expect((error as TaskTransitionError).code).toBe(409);
      expect((error as TaskTransitionError).message).toContain(
        "Worker One is paused: rest"
      );
      expect(consults.spawns).toBe(0);
    });

    it("a finding told to a lead", async () => {
      const sessionId = await leadSession();
      const main = await createTask({
        title: "Lead main",
        status: "in_progress",
        kind: "work",
        teamId,
        sessionId,
      });
      const told = await flow.tell(
        main.id,
        "The checks failed",
        "task-message-finding-1",
        { by: "program" }
      );
      await drain(flow);
      expect(told).toBe(false);
      expect(callsMade()).toBe(0);
      const fresh = await unit.tasks.get(main.id);
      expect(fresh.status).toBe("blocked");
      expect(fresh.waiting).toEqual({
        on: "paused",
        who: lead.id,
        why: "Lead One is paused: lead rest",
      });
      const thread = await unit.tasks.wholeThread(main.id);
      expect(thread.find((row) => row.id === "kept-finding-1")?.text).toBe(
        "The checks failed"
      );
      expect(
        thread.find((row) => row.id === "held-kept-finding-1")?.facts?.held
      ).toBe("kept-finding-1");
    });

    it("a lead that was cut", async () => {
      const sessionId = await leadSession();
      const main = await createTask({
        title: "Lead main",
        status: "in_progress",
        kind: "work",
        teamId,
        sessionId,
        agentProfileId: lead.id,
      });
      await sessions.append(sessionId, "turn/start", { inputId: "old" });
      await flow.recover();
      await drain(flow);
      expect(callsMade()).toBe(0);
      const fresh = await unit.tasks.get(main.id);
      expect(fresh.status).toBe("blocked");
      expect(fresh.waiting?.on).toBe("paused");
      const thread = await unit.tasks.wholeThread(main.id);
      expect(thread.some((row) => row.facts?.cut === true)).toBe(false);
    });
  });

  it("the present turn ends and nothing follows", async () => {
    const task = await createTask({
      title: "Working",
      status: "todo",
      agentProfileId: worker.id,
    });
    await flow.start(task.id, { by: "person" });
    await profiles.pause(worker.id, "rest");
    runs.finish("run-1", { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain(flow);
    expect(runs.continues()).toHaveLength(0);
    expect(runs.starts()).toHaveLength(1);
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_review");
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.some((row) => row.kind === "report")).toBe(true);
  });

  it("resumed twice starts each thing once", async () => {
    await profiles.pause(worker.id, "rest");
    const task = await createTask({
      title: "Wait",
      status: "todo",
      agentProfileId: worker.id,
      requesterSessionId: "requester",
    });
    await flow.startReady();
    await drain(flow);
    expect(runs.starts()).toHaveLength(0);
    await profiles.resume(worker.id);
    await Promise.all([
      flow.agentResumed(worker.id),
      flow.agentResumed(worker.id),
    ]);
    await drain(flow);
    expect(runs.starts()).toHaveLength(1);
    expect((await unit.tasks.get(task.id)).status).toBe("in_progress");
  });

  it("resumed twice starts a cut lead once, its main in progress and then ended", async () => {
    const sessionId = await leadSession();
    await profiles.pause(lead.id, "lead rest");
    const main = await createTask({
      title: "Lead main",
      status: "blocked",
      kind: "work",
      teamId,
      sessionId,
      agentProfileId: lead.id,
      waiting: { on: "paused", who: lead.id, why: "Lead One is paused: lead rest" },
    });
    await createTask({
      title: "Done child",
      status: "done",
      teamId,
      sessionId,
      parentId: main.id,
      agentProfileId: worker.id,
      requesterSessionId: sessionId,
    });
    await sessions.append(sessionId, "turn/start", { inputId: "old" });
    await profiles.resume(lead.id);
    await Promise.all([
      flow.agentResumed(lead.id),
      flow.agentResumed(lead.id),
    ]);
    await drain(flow);
    expect(agents.turns.filter((turn) => turn.sessionId === sessionId)).toHaveLength(1);
    const fresh = await unit.tasks.get(main.id);
    expect(fresh.status).toBe("in_progress");
    expect(fresh.waiting).toBeUndefined();
    await sessions.append(sessionId, "turn/end", { status: "done", turnId: "turn-1" });
    await sessions.append(sessionId, "assistant/message", {
      message: { content: "All set.\nSTATUS: DONE" },
    });
    await flow.wake(sessionId);
    await drain(flow);
    const ended = await unit.tasks.get(main.id);
    expect(ended.status).toBe("in_review");
    expect(ended.status).not.toBe("in_progress");
  });

  it("resumed twice starts a cut lead with waited rows once", async () => {
    const sessionId = await leadSession();
    await profiles.pause(lead.id, "lead rest");
    const main = await createTask({
      title: "Lead main",
      status: "blocked",
      kind: "work",
      teamId,
      sessionId,
      agentProfileId: lead.id,
      waiting: { on: "paused", who: lead.id, why: "Lead One is paused: lead rest" },
    });
    await unit.tasks.say({
      id: "kept-child-1",
      taskId: main.id,
      kind: "message",
      author: "program",
      text: "A message that waited",
    });
    await sessions.append(sessionId, "turn/start", { inputId: "old" });
    await profiles.resume(lead.id);
    await Promise.all([
      flow.agentResumed(lead.id),
      flow.agentResumed(lead.id),
    ]);
    await drain(flow);
    const turns = agents.turns.filter((turn) => turn.sessionId === sessionId);
    expect(turns).toHaveLength(1);
    expect(turns[0].id).toBe("task-message-kept-child-1");
  });

  it("a subtask of a paused agent holds back no other result", async () => {
    await profiles.pause(worker.id, "rest");
    const sessionId = await leadSession();
    const main = await createTask({
      title: "Lead main",
      status: "in_progress",
      kind: "work",
      teamId,
      sessionId,
      agentProfileId: lead.id,
    });
    await createTask({
      title: "Paused subtask",
      status: "todo",
      teamId,
      sessionId,
      parentId: main.id,
      agentProfileId: worker.id,
      requesterSessionId: sessionId,
      waiting: { on: "paused", who: worker.id, why: "Worker One is paused: rest" },
    });
    await createTask({
      title: "Done subtask",
      status: "done",
      teamId,
      sessionId,
      parentId: main.id,
      agentProfileId: worker.id,
      requesterSessionId: sessionId,
      notice: "due",
    });
    await flow.wake(sessionId);
    await drain(flow);
    expect(agents.turns).toHaveLength(1);
    expect(agents.turns[0].content).not.toContain("still work");
  });

  it("a restart while paused keeps everything waiting", async () => {
    await profiles.pause(worker.id, "rest");
    const task = await createTask({
      title: "Wait",
      status: "todo",
      agentProfileId: worker.id,
      requesterSessionId: "requester",
    });
    await flow.startReady();
    await drain(flow);
    const before = await unit.tasks.get(task.id);
    expect(before.waiting?.on).toBe("paused");
    stop();
    const second = new TaskFlowService();
    const stopSecond = second.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions: sessions as any,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      consults: consults as any,
    });
    try {
      await second.recover();
      await drain(second);
      expect(runs.starts()).toHaveLength(0);
      const after = await unit.tasks.get(task.id);
      expect(after.status).toBe("todo");
      expect(after.waiting?.on).toBe("paused");
    } finally {
      stopSecond();
    }
  });

  it("a message kept while paused is told after the resume, once", async () => {
    const task = await createTask({
      title: "Talk",
      status: "in_progress",
      agentProfileId: worker.id,
    });
    await seedRun("run-old", task.id, worker.id);
    await unit.tasks.setRoute(task.id, { runId: "run-old", sessionId: "run-old" }, undefined as any);
    await unit.tasks.settle(task.id, { holder: "flow-old" } as any);
    await profiles.pause(worker.id, "rest");
    const sent = await flow.message(task.id, { author: lead.id, text: "hold on" });
    expect(sent.delivered).toBe("kept");
    expect(sent.note).toBe(
      "Worker One is paused. It reads your message when it is resumed."
    );
    expect(runs.continues()).toHaveLength(0);
    const blocked = await unit.tasks.get(task.id);
    expect(blocked.status).toBe("blocked");
    expect(blocked.waiting?.on).toBe("paused");
    // A restart while paused keeps it waiting.
    stop();
    const second = new TaskFlowService();
    const stopSecond = second.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions: sessions as any,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      consults: consults as any,
    });
    try {
      await second.recover();
      await drain(second);
      expect(runs.continues()).toHaveLength(0);
      await profiles.resume(worker.id);
      await drain(second);
      await new Promise((resolve) => setTimeout(resolve, 20));
      await drain(second);
      const continues = runs.continues();
      expect(continues).toHaveLength(1);
      expect(continues[0].input.prompt).toContain("You were paused and go on now.");
      expect(continues[0].input.prompt).toContain("hold on");
      expect(continues[0].input.messageId).toBe(`task-message-${sent.row.id}`);
    } finally {
      stopSecond();
    }
  });

  it("a row with told true never waits", () => {
    const thread = [
      {
        id: "a",
        taskId: "t",
        kind: "message" as const,
        author: "program",
        text: "said",
        facts: { told: true },
        createdAt: 1,
      },
      {
        id: "b",
        taskId: "t",
        kind: "message" as const,
        author: "program",
        text: "waits",
        createdAt: 2,
      },
    ];
    expect(waitingRows(thread, new Set()).map((row) => row.id)).toEqual(["b"]);
  });

  it("a review that waited for a paused reviewer starts once and counts no round", async () => {
    await profiles.pause(reviewer.id, "review rest");
    const sessionId = await leadSession();
    const main = await createTask({
      title: "Parent",
      status: "done",
      kind: "code",
      teamId,
      workspaceId,
      agentProfileId: lead.id,
      sessionId,
    });
    const task = await createTask({
      title: "Code",
      status: "todo",
      kind: "code",
      teamId,
      workspaceId,
      worktrees: true,
      parentId: main.id,
      agentProfileId: worker.id,
      requesterSessionId: sessionId,
    });
    await flow.start(task.id, { by: "person" });
    await drain(flow);
    const started = runs.starts().find((call) => call.taskId === task.id)!;
    runs.finish(started.runId!, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain(flow);
    expect(runs.reviews(task.id)).toHaveLength(0);
    const waiting = await unit.tasks.get(task.id);
    expect(waiting.status).toBe("in_review");
    expect(waiting.waiting?.on).toBe("paused");
    expect(waiting.rounds ?? 0).toBe(0);
    await profiles.resume(reviewer.id);
    await Promise.all([
      flow.agentResumed(reviewer.id),
      flow.agentResumed(reviewer.id),
    ]);
    await drain(flow);
    expect(runs.reviews(task.id)).toHaveLength(1);
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.rounds ?? 0).toBe(0);
    expect(fresh.waiting?.on).toBe("reviewer");
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) => row.kind === "verdict" && row.facts?.verdict === "failed"
      )
    ).toBe(false);
  });

  it("a review that ends with no verdict while the reviewer is paused waits and is not failed", async () => {
    const sessionId = await leadSession();
    const main = await createTask({
      title: "Parent",
      status: "done",
      kind: "code",
      teamId,
      workspaceId,
      agentProfileId: lead.id,
      sessionId,
    });
    const task = await createTask({
      title: "Code",
      status: "todo",
      kind: "code",
      teamId,
      workspaceId,
      worktrees: true,
      parentId: main.id,
      agentProfileId: worker.id,
      requesterSessionId: sessionId,
    });
    await flow.start(task.id, { by: "person" });
    await drain(flow);
    const started = runs.starts().find((call) => call.taskId === task.id)!;
    runs.finish(started.runId!, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain(flow);
    const review = runs.reviews(task.id)[0];
    expect(review).toBeTruthy();
    await profiles.pause(reviewer.id, "review rest");
    runs.finish(review.runId!, { status: "done", content: "Looks mostly fine." });
    await drain(flow);
    const waiting = await unit.tasks.get(task.id);
    expect(waiting.status).toBe("in_review");
    expect(waiting.waiting?.on).toBe("paused");
    expect(waiting.waiting?.who).toBe(reviewer.id);
    expect(waiting.rounds ?? 0).toBe(0);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) => row.kind === "verdict" && row.facts?.verdict === "failed"
      )
    ).toBe(false);
    await profiles.resume(reviewer.id);
    await Promise.all([
      flow.agentResumed(reviewer.id),
      flow.agentResumed(reviewer.id),
    ]);
    await drain(flow);
    expect(runs.reviews(task.id)).toHaveLength(2);
  });

  it("recover releases only agents of open tasks and runs the choosing queue once", async () => {
    await createTask({
      title: "Old done",
      status: "done",
      agentProfileId: reviewer.id,
    });
    await createTask({
      title: "Waits for person",
      status: "in_review",
      agentProfileId: worker.id,
      waiting: { on: "person", who: "person", why: "Asked" },
    });
    const held = vi.spyOn(flow as any, "heldByPause");
    const next = vi.spyOn(flow as any, "next");
    await flow.recover();
    await drain(flow);
    expect([...new Set(held.mock.calls.map((call) => call[0]))]).toEqual([
      worker.id,
    ]);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("a pause that cannot be read logs a warning and lets the start go on", async () => {
    await profiles.pause(worker.id, "rest");
    (profiles as any).pausedOf = async () => {
      throw new Error("pause store down");
    };
    const logCtx = vi.spyOn(flow as any, "logCtx");
    try {
      const task = await createTask({
        title: "Ready",
        status: "todo",
        agentProfileId: worker.id,
      });
      await flow.start(task.id, { by: "person" });
      await drain(flow);
    } finally {
      delete (profiles as any).pausedOf;
    }
    expect(
      logCtx.mock.calls.some((call) => call[1] === "heldByPause")
    ).toBe(true);
    expect(runs.starts()).toHaveLength(1);
  });

  it("a question routed to a paused agent stays with it and is not redirected", async () => {
    await profiles.pause(worker.id, "rest");
    const sessionId = await leadSession();
    const main = await createTask({
      title: "Lead main",
      status: "in_progress",
      kind: "work",
      teamId,
      sessionId,
      agentProfileId: lead.id,
    });
    const workerTask = await createTask({
      title: "Worker task",
      status: "in_progress",
      teamId,
      sessionId,
      parentId: main.id,
      agentProfileId: worker.id,
      runId: "run-w",
    });
    await seedRun("run-w", workerTask.id, worker.id);
    const asked = await flow.ask(sessionId, {
      question: "Which data source?",
      options: [{ label: "A" }],
      to: "worker-one",
    });
    await drain(flow);
    expect(asked.to).toBe(worker.id);
    const thread = await unit.tasks.wholeThread(main.id);
    expect(
      thread.find((row) => row.id === asked.asked)?.question?.to
    ).toBe(worker.id);
    expect(
      thread.some(
        (row) => row.kind === "status" && row.text.includes("cannot answer")
      )
    ).toBe(false);
    const fresh = await unit.tasks.get(main.id);
    expect(fresh.waiting?.on).toBe("agent");
    expect(fresh.waiting?.who).toBe(worker.id);
    const workerThread = await unit.tasks.wholeThread(workerTask.id);
    expect(
      workerThread.some((row) => row.id === `kept-${asked.asked}-asked`)
    ).toBe(true);
    expect(
      workerThread.some(
        (row) => row.id === `held-kept-${asked.asked}-asked`
      )
    ).toBe(true);
    expect(runs.continues("run-w")).toHaveLength(0);
  });

  it("Start by the person is refused with the reason", async () => {
    await profiles.pause(worker.id, "rest");
    const todo = await createTask({
      title: "Start",
      status: "todo",
      agentProfileId: worker.id,
    });
    const blocked = await createTask({
      title: "Retry",
      status: "blocked",
      agentProfileId: worker.id,
    });
    const startError = await flow
      .start(todo.id, { by: "person" })
      .catch((error: unknown) => error);
    expect(startError).toBeInstanceOf(TaskTransitionError);
    expect((startError as TaskTransitionError).code).toBe(409);
    expect((startError as TaskTransitionError).message).toContain(
      "Worker One is paused: rest"
    );
    const retryError = await flow
      .retry(blocked.id, { by: "person" })
      .catch((error: unknown) => error);
    expect(retryError).toBeInstanceOf(TaskTransitionError);
    expect((retryError as TaskTransitionError).message).toContain(
      "Worker One is paused: rest"
    );
    const assignError = await flow
      .assign(blocked.id, { kind: "agent", agentProfileId: worker.id }, { by: "person" })
      .catch((error: unknown) => error);
    expect(assignError).toBeInstanceOf(TaskTransitionError);
    expect((assignError as TaskTransitionError).message).toContain(
      "Worker One is paused: rest"
    );
    expect(callsMade()).toBe(0);
  });
});
