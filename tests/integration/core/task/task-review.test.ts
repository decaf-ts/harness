import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface RunCall {
  kind: "start" | "continue" | "cancel";
  runId?: string;
  taskId?: string;
  request?: Record<string, any>;
  input?: Record<string, any>;
}

class FakeSessions {
  sessions = new Map<string, Record<string, any>>();
  events = new Map<string, Array<{ type: string; payload: Record<string, any> }>>();
  closing = false;
  turnRunning = new Set<string>();

  async createSession(session: Record<string, any>) {
    this.sessions.set(session.sessionId, { ...session });
    return session;
  }

  async getSession(id: string) {
    const session = this.sessions.get(id);
    if (!session) throw new SessionNotFoundError(`Session "${id}" was not found`);
    return session;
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
  throwOnStart?: (request: Record<string, any>) => Error | undefined;

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>) {
    const failure = this.throwOnStart?.(request);
    if (failure) throw failure;
    const runId = `agentic-${++this.counter}`;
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
    const current = this.views.get(runId);
    if (!current) throw new Error(`unknown run ${runId}`);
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

  workStarts(taskId?: string): RunCall[] {
    return this.starts().filter(
      (call) =>
        call.request?.role !== "review" &&
        (taskId === undefined || call.taskId === taskId)
    );
  }
}

class FakeAgents {
  turns: Array<{ sessionId: string; content: string; id: string }> = [];

  constructor(private readonly sessions: FakeSessions) {}

  async runTurn(
    sessionId: string,
    input: { content: string; id: string },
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
    await this.sessions.append(sessionId, "turn/end", { status: "running" });
    options.onInputCommitted?.();
    return {};
  }
}

class FakeDelivery implements TaskDelivery {
  opens = 0;
  commitCalls = 0;
  merges: Array<Record<string, any>> = [];
  closes: Array<Record<string, any>> = [];
  headValue = "head-1";
  snapshotValue = "tree-1";
  changedFiles: string[] = ["a.txt"];
  private counter = 0;

  async present(): Promise<boolean> {
    return true;
  }

  async head(): Promise<string> {
    return this.headValue;
  }

  async summary() {
    return { commits: 1, files: [{ path: "a.txt", added: 1, removed: 0 }] };
  }

  async available() {
    return this.availableImpl();
  }

  availableImpl = () => ({ ok: true, branch: "main" });

  async open(request: { taskId: string; workspaceId: string; from?: string }) {
    this.opens += 1;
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
    this.commitCalls += 1;
    return { committed: false };
  }

  snapshotImpl?: () => string;

  async snapshot(): Promise<string> {
    return this.snapshotImpl ? this.snapshotImpl() : this.snapshotValue;
  }

  async changes() {
    return {
      patch: "diff --git a/a.txt b/a.txt\n+a\n",
      stat: "1 file changed",
      files: [...this.changedFiles],
      empty: this.changedFiles.length === 0,
      bytes: 34,
    };
  }

  async merge(request: Record<string, any>) {
    this.merges.push({ ...request });
    return { ok: true as const, commit: `merge-${this.merges.length}` };
  }

  async close(worktree: { path: string }, workspaceId: string) {
    this.closes.push({ path: worktree.path, workspaceId });
    return { removed: true };
  }
}

class FakeChecks {
  resolveImpl: () => any = () => ({
    workspaceId: "",
    source: "none",
    setupMinutes: 30,
    checks: [],
  });
  runImpl?: () => Promise<any[]>;

  async resolve() {
    return this.resolveImpl();
  }

  async setup() {
    return undefined;
  }

  async run() {
    return this.runImpl ? this.runImpl() : [];
  }

  async approveFile() {
    return this.resolveImpl();
  }
}

describe("TaskFlowService with the reviewer (fakes)", () => {
  let unit: ScopingUnit;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let sessions: FakeSessions;
  let agents: FakeAgents;
  let delivery: FakeDelivery;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let lead: any;
  let worker: any;
  let reviewer: any;
  let reviewerTwo: any;
  let workspaceId: string;
  let stop: () => void;
  let disposeDelivery: () => void;
  let checks: FakeChecks;
  let deps: any;
  let sessionCounter = 0;

  beforeEach(async () => {
    sessionCounter = 0;
    unit = await bootScopingUnit("harness-task-review");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    lead = await profiles.create({
      name: "Lead Agent",
      persona: "Leads.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    worker = await profiles.create({
      name: "Worker One",
      persona: "Works.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    reviewer = await profiles.create({
      name: "Reviewer One",
      persona: "Reviews.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    reviewerTwo = await profiles.create({
      name: "Reviewer Two",
      persona: "Reviews too.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    workspaceId = await unit.newWorkspace("Review workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    delivery = new FakeDelivery();
    checks = new FakeChecks();
    deps = {
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (profiles.runtimeForRun as any)(id, place, ...args),
        list: async (...args: any[]) => (profiles.list as any)(...args),
      } as any,
      permissions: {
        approveAgentStart: async (
          mode: string | undefined,
          approve?: () => Promise<unknown>
        ) => {
          if ((mode === "auto" || mode === "full") && approve) await approve();
        },
      },
      sessions: sessions as any,
      agents: agents as any,
      hierarchies,
    };
    flow = new TaskFlowService();
    stop = flow.initialize(deps);
    disposeDelivery = flow.useDelivery(delivery);
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
  });

  afterEach(async () => {
    disposeDelivery();
    stop();
    await unit.dispose();
  });

  async function drain(): Promise<void> {
    for (let round = 0; round < 120; round += 1) {
      const pending = [...(flow as any).taskQueues.values()] as Promise<void>[];
      const wakes = [...(flow as any).wakeQueues.values()] as Promise<void>[];
      const choosing = (flow as any).choosing as Promise<void>;
      if (!pending.length && !wakes.length) {
        await new Promise((resolve) => setTimeout(resolve, 3));
        const still = (flow as any).taskQueues as Map<string, Promise<void>>;
        const stillWakes = (flow as any).wakeQueues as Map<string, Promise<void>>;
        if (
          !still.size &&
          !stillWakes.size &&
          (flow as any).choosing === choosing
        ) {
          return;
        }
      }
      await Promise.all([...pending, ...wakes, choosing]);
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  async function waitUntil(check: () => Promise<boolean> | boolean) {
    for (let attempt = 0; attempt < 600; attempt += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("condition never held");
  }

  async function team(options: Record<string, any> = {}) {
    const created = await hierarchies.create({
      name: `Team ${++sessionCounter}`,
      rootAgentId: lead.id,
      reviewerAgentId: reviewer.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
      ...options,
    });
    return created.id;
  }

  async function leadSession(teamId: string) {
    const sessionId = `lead-${++sessionCounter}`;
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

  async function createTask(fields: Record<string, any>): Promise<TaskView> {
    const {
      teamId,
      sessionId,
      requesterSessionId,
      worktrees,
      ...rest
    } = fields;
    const created = await unit.tasks.create(rest as any);
    const patch: Record<string, any> = {};
    if (teamId !== undefined) patch.teamId = teamId;
    if (sessionId !== undefined) patch.sessionId = sessionId;
    if (requesterSessionId !== undefined) {
      patch.requesterSessionId = requesterSessionId;
    }
    if (worktrees !== undefined) patch.worktrees = worktrees;
    if (Object.keys(patch).length) {
      await unit.tasks.settle(created.id, patch as any);
    }
    return unit.tasks.get(created.id);
  }

  const parents = new Map<string, string>();

  async function doneMain(teamId: string, requesterSessionId: string) {
    const key = `${teamId}:${requesterSessionId}`;
    if (!parents.has(key)) {
      const main = await createTask({
        title: "Parent task",
        status: "done",
        kind: "code",
        workspaceId,
        teamId,
        agentProfileId: lead.id,
        sessionId: requesterSessionId,
      });
      parents.set(key, main.id);
    }
    return parents.get(key)!;
  }

  async function subtask(
    teamId: string,
    requesterSessionId: string,
    extra: Record<string, any> = {}
  ): Promise<TaskView> {
    const { parentId, ...rest } = extra;
    return createTask({
      title: "Subtask",
      status: "todo",
      kind: "work",
      workspaceId,
      worktrees: true,
      agentProfileId: worker.id,
      teamId,
      requesterSessionId,
      parentId: parentId ?? (await doneMain(teamId, requesterSessionId)),
      ...rest,
    });
  }

  async function startWork(task: TaskView, content = "Done.\nSTATUS: DONE") {
    await flow.start(task.id, { by: "person" });
    await drain();
    const started = runs.workStarts(task.id).at(-1);
    expect(started, "a work run started").toBeTruthy();
    runs.finish(started!.runId!, { status: "done", content });
    await drain();
    return started!.runId!;
  }

  async function finishReview(
    runId: string,
    patch: Partial<AgenticRunView> = {
      status: "done",
      content: "Looks good.\nVERDICT: APPROVE",
    }
  ) {
    runs.finish(runId, patch);
    await drain();
  }

  async function reviewOf(task: TaskView): Promise<RunCall> {
    await waitUntil(() => runs.reviews(task.id).length > 0);
    return runs.reviews(task.id).at(-1)!;
  }

  it("approves a subtask and merges it with no model of the lead called", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat, { kind: "code" });
    await startWork(task);
    const review = await reviewOf(task);
    expect(review.request?.rootAgentId).toBe(reviewer.id);
    await finishReview(review.runId!);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(delivery.merges).toHaveLength(1);
    expect(agents.turns).toHaveLength(0);
    expect(
      runs.starts().filter((call) => call.request?.rootAgentId === lead.id)
    ).toHaveLength(0);
    const thread = await unit.tasks.wholeThread(task.id);
    const verdict = thread.find((row) => row.kind === "verdict");
    expect(verdict?.author).toBe(reviewer.id);
    expect(verdict?.facts?.verdict).toBe("approve");
  });

  it("sends the findings back and counts the round", async () => {
    const teamId = await team({ reviewRounds: 2 });
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    const workRun = await startWork(task);
    const review = await reviewOf(task);
    await finishReview(review.runId!, {
      status: "done",
      content: "Needs a test.\nVERDICT: CHANGES - add a test",
    });
    const stored = await unit.tasks.get(task.id);
    expect(stored.rounds).toBe(1);
    expect(stored.status).toBe("in_progress");
    const sent = runs.continues().filter((call) => call.runId === workRun);
    expect(sent).toHaveLength(1);
    expect(String(sent[0].input?.prompt)).toContain(
      "The reviewer asks for changes (round 1 of 2):"
    );
    expect(String(sent[0].input?.prompt)).toContain("Needs a test.");
    const thread = await unit.tasks.wholeThread(task.id);
    const verdict = thread.find((row) => row.kind === "verdict");
    expect(verdict?.facts?.verdict).toBe("changes");
    expect(verdict?.facts?.round).toBe(1);
    expect(sent[0].input?.messageId).toBe(`task-message-${verdict?.id}`);
  });

  it("after the last round it waits for the person", async () => {
    const teamId = await team({ reviewRounds: 2 });
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    const workRun = await startWork(task);
    await finishReview((await reviewOf(task)).runId!, {
      status: "done",
      content: "One.\nVERDICT: CHANGES - first",
    });
    runs.finish(workRun, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain();
    await waitUntil(() => runs.reviews(task.id).length === 2);
    await finishReview(runs.reviews(task.id)[1].runId!, {
      status: "done",
      content: "Two.\nVERDICT: CHANGES - second",
    });
    runs.finish(workRun, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain();
    await waitUntil(() => runs.reviews(task.id).length === 3);
    await finishReview(runs.reviews(task.id)[2].runId!, {
      status: "done",
      content: "Three.\nVERDICT: CHANGES - third",
    });
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The review ended after 2 rounds: third",
    });
    expect(stored.rounds).toBe(2);
    expect(runs.continues()).toHaveLength(2);
  });

  it("zero rounds goes to the person at once", async () => {
    const teamId = await team({ reviewRounds: 0 });
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    await finishReview((await reviewOf(task)).runId!, {
      status: "done",
      content: "No.\nVERDICT: CHANGES - not close",
    });
    const stored = await unit.tasks.get(task.id);
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The review ended after 0 rounds: not close",
    });
    expect(stored.rounds).toBe(0);
    expect(runs.continues()).toHaveLength(0);
  });

  it("no change starts no reviewer and counts nothing", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const main = await createTask({
      title: "Main work",
      status: "in_progress",
      kind: "code",
      workspaceId,
      teamId,
      agentProfileId: lead.id,
      sessionId: leadChat,
    });
    const task = await subtask(teamId, leadChat, {
      kind: "code",
      parentId: main.id,
    });
    delivery.changedFiles = [];
    await flow.start(task.id, { by: "person" });
    await drain();
    const started = runs.workStarts(task.id).at(-1)!;
    runs.finish(started.runId!, {
      status: "done",
      content: "Did nothing.\nSTATUS: DONE",
    });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "No change was made",
    });
    expect(runs.reviews()).toHaveLength(0);
    expect(stored.rounds ?? 0).toBe(0);
    await waitUntil(() => agents.turns.length > 0);
    expect(agents.turns.some((turn) => turn.content.includes("BLOCKED - No change was made"))).toBe(true);
  });

  it("a missing verdict is asked once", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    const review = await reviewOf(task);
    await finishReview(review.runId!, {
      status: "done",
      content: "I read it, nothing to say.",
    });
    const asked = runs.continues().filter((call) => call.runId === review.runId);
    expect(asked).toHaveLength(1);
    expect(String(asked[0].input?.prompt)).toBe(
      "Your review has no verdict. Repeat only the last line."
    );
    await finishReview(review.runId!, {
      status: "done",
      content: "Still no line.",
    });
    expect(
      runs.continues().filter((call) => call.runId === review.runId)
    ).toHaveLength(1);
    const thread = await unit.tasks.wholeThread(task.id);
    const failed = thread.filter(
      (row) => row.kind === "verdict" && row.facts?.verdict === "failed"
    );
    expect(failed).toHaveLength(1);
    expect(runs.reviews(task.id)).toHaveLength(2);
  });

  it("the main task waits for the person also when the reviewer approved", async () => {
    const teamId = await team({ approveMain: "person" });
    const main = await createTask({
      title: "Main work",
      status: "todo",
      kind: "work",
      workspaceId,
      teamId,
      agentProfileId: lead.id,
    });
    await startWork(main);
    const review = await reviewOf(main);
    expect(review.request?.rootAgentId).toBe(reviewer.id);
    await finishReview(review.runId!);
    const stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
  });

  it("the main task is approved by the program when the team says so", async () => {
    const teamId = await team({ approveMain: "reviewer" });
    const main = await createTask({
      title: "Main work",
      status: "todo",
      kind: "work",
      workspaceId,
      teamId,
      agentProfileId: lead.id,
    });
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    const stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("done");
  });

  it("a place with its own reviewer uses it", async () => {
    const teamId = await team({
      nodes: [
        {
          agentProfileId: worker.id,
          parentAgentProfileId: lead.id,
          reviewerAgentId: reviewerTwo.id,
        },
      ],
    });
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    const review = await reviewOf(task);
    expect(review.request?.rootAgentId).toBe(reviewerTwo.id);
  });

  it("each round is a new conversation, and the agent keeps its own", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    const workRun = await startWork(task);
    const first = await reviewOf(task);
    await finishReview(first.runId!, {
      status: "done",
      content: "One.\nVERDICT: CHANGES - fix it",
    });
    runs.finish(workRun, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain();
    await waitUntil(() => runs.reviews(task.id).length === 2);
    const second = runs.reviews(task.id)[1];
    expect(second.runId).not.toBe(first.runId);
    const stored = await unit.tasks.get(task.id);
    expect(stored.runId).toBe(workRun);
    expect(stored.sessionId).toBe(workRun);
  });

  it("changes asked on the main task reach the lead", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const main = await createTask({
      title: "Main work",
      status: "in_progress",
      kind: "work",
      workspaceId,
      teamId,
      agentProfileId: lead.id,
      sessionId: leadChat,
    });
    const done = await subtask(teamId, leadChat, {
      parentId: main.id,
      status: "done",
    });
    await sessions.append(leadChat, "assistant/message", {
      message: { role: "assistant", content: "Report.\nSTATUS: DONE" },
    });
    await sessions.append(leadChat, "turn/end", { status: "done", turnId: "t1" });
    await flow.wake(leadChat);
    await drain();
    await waitUntil(() => runs.reviews(main.id).length > 0);
    const review = await reviewOf(main);
    await finishReview(review.runId!, {
      status: "done",
      content: "Needs more.\nVERDICT: CHANGES - add the missing piece",
    });
    expect(done.status).toBe("done");
    expect(agents.turns).toHaveLength(1);
    expect(agents.turns[0].content).toContain(
      "The reviewer asks for changes (round 1 of 2):"
    );
    expect(agents.turns[0].content).toContain("Needs more.");
    const stored = await unit.tasks.get(main.id);
    expect(stored.rounds).toBe(1);
    expect(stored.status).toBe("in_progress");
  });

  it("the end of a review is handled, and the task keeps its run", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat, { kind: "code" });
    const workRun = await startWork(task);
    const review = await reviewOf(task);
    const prompt = String(review.request?.prompt ?? "");
    expect(prompt).toContain("VERDICT: APPROVE");
    await finishReview(review.runId!);
    const stored = await unit.tasks.get(task.id);
    expect(stored.runId).toBe(workRun);
    expect(stored.sessionId).toBe(workRun);
    const thread = await unit.tasks.wholeThread(task.id);
    const verdict = thread.find((row) => row.kind === "verdict");
    expect(verdict?.facts).toMatchObject({
      verdict: "approve",
      round: 1,
      sessionId: review.runId,
      content: "tree-1",
      head: "head-1",
    });
    expect(typeof verdict?.facts?.since).toBe("string");
    expect(String(verdict?.facts?.since).length).toBeGreaterThan(0);
  });

  it("a review that fails starts again, and the third one waits for the person", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    await finishReview((await reviewOf(task)).runId!, {
      status: "error",
      error: "model gone",
    });
    await waitUntil(() => runs.reviews(task.id).length === 2);
    await finishReview(runs.reviews(task.id)[1].runId!, {
      status: "error",
      error: "model gone",
    });
    await waitUntil(() => runs.reviews(task.id).length === 3);
    await finishReview(runs.reviews(task.id)[2].runId!, {
      status: "error",
      error: "model gone",
    });
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The review failed 3 times",
    });
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.filter(
        (row) => row.kind === "verdict" && row.facts?.verdict === "failed"
      )
    ).toHaveLength(3);
    expect(runs.reviews(task.id)).toHaveLength(3);
  });

  it("a card with no team waits for the person", async () => {
    const task = await createTask({
      title: "Alone",
      status: "todo",
      kind: "work",
      workspaceId,
      agentProfileId: worker.id,
    });
    await startWork(task);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    expect(runs.reviews()).toHaveLength(0);
  });

  it("a review stopped by the person does not start again", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    const review = await reviewOf(task);
    await finishReview(review.runId!, {
      status: "cancelled",
    } as Partial<AgenticRunView>);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The review was stopped",
    });
    expect(runs.reviews(task.id)).toHaveLength(1);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) => row.kind === "verdict" && row.facts?.verdict === "failed"
      )
    ).toBe(true);
  });

  it("a message during the review waits for its end", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    const workRun = await startWork(task);
    const review = await reviewOf(task);
    const sent = await flow.message(task.id, {
      author: "person",
      text: "hello",
    });
    await drain();
    expect(sent.delivered).toBe("when its turn ends");
    expect(runs.continues()).toHaveLength(0);
    await finishReview(review.runId!, {
      status: "done",
      content: "Fix it.\nVERDICT: CHANGES - please fix",
    });
    expect(runs.continues()).toHaveLength(1);
    expect(String(runs.continues()[0].input?.prompt)).toContain("hello");
    expect((await unit.tasks.get(task.id)).runId).toBe(workRun);
  });

  it("with no limit it goes on after the fifth round", async () => {
    const teamId = await team({ unlimitedReview: true });
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    const workRun = await startWork(task);
    for (let round = 1; round <= 5; round += 1) {
      const review = await reviewOf(task);
      await finishReview(review.runId!, {
        status: "done",
        content: `Round ${round}.\nVERDICT: CHANGES - again ${round}`,
      });
      expect(runs.continues()).toHaveLength(round);
      expect(String(runs.continues()[round - 1].input?.prompt)).toContain(
        `The reviewer asks for changes (round ${round}):`
      );
      if (round < 5) {
        runs.finish(workRun, {
          status: "done",
          content: "Done.\nSTATUS: DONE",
        });
        await drain();
        await waitUntil(() => runs.reviews(task.id).length === round + 1);
      }
    }
    const stored = await unit.tasks.get(task.id);
    expect(stored.rounds).toBe(5);
    expect(stored.status).toBe("in_progress");
    expect(stored.waiting?.on).not.toBe("person");
  });

  it("the same change is not reviewed twice", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat, { kind: "code" });
    const workRun = await startWork(task);
    await finishReview((await reviewOf(task)).runId!, {
      status: "done",
      content: "One.\nVERDICT: CHANGES - fix",
    });
    runs.finish(workRun, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Nothing changed since the last review",
    });
    expect(runs.reviews(task.id)).toHaveLength(1);
    expect(stored.rounds).toBe(1);
  });

  it("a branch that moved after the approval is reviewed again, once, then the person, and the approval of the person passes", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat, { kind: "code" });
    const workRun = await startWork(task);
    const first = await reviewOf(task);
    delivery.headValue = "head-2";
    await finishReview(first.runId!);
    await waitUntil(() => runs.reviews(task.id).length === 2);
    const second = runs.reviews(task.id)[1];
    const thread = await unit.tasks.wholeThread(task.id);
    const moved = thread.find(
      (row) => row.kind === "status" && row.facts?.step === "moved"
    );
    expect(moved?.text).toBe("The branch changed after the review");
    expect(delivery.merges).toHaveLength(0);
    delivery.headValue = "head-3";
    await finishReview(second.runId!);
    const waited = await unit.tasks.get(task.id);
    expect(waited.status).toBe("in_review");
    expect(waited.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The branch changed twice after the review",
    });
    expect(runs.reviews(task.id)).toHaveLength(2);
    expect(delivery.merges).toHaveLength(0);
    await flow.approve(task.id, { by: "person" });
    await drain();
    const done = await unit.tasks.get(task.id);
    expect(done.status).toBe("done");
    expect(delivery.merges).toHaveLength(1);
    expect(workRun).toBeTruthy();
  });

  it("with no worktrees an approval ends the task, with its change not committed", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    delivery.availableImpl = () => ({ ok: false });
    const task = await subtask(teamId, leadChat, {
      kind: "code",
      worktrees: false,
    });
    await startWork(task);
    const review = await reviewOf(task);
    await finishReview(review.runId!);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(delivery.commitCalls).toBe(0);
    expect(delivery.merges).toHaveLength(0);
  });

  it("a file that the checks left does not start another review", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    disposeDelivery();
    stop();
    flow = new TaskFlowService();
    stop = flow.initialize({ ...deps, checks: checks as any });
    disposeDelivery = flow.useDelivery(delivery);
    const task = await subtask(teamId, leadChat, { kind: "code" });
    delivery.snapshotImpl = () => `tree:${delivery.changedFiles.join(",")}`;
    checks.resolveImpl = () => ({
      workspaceId: "",
      source: "stored",
      setupMinutes: 30,
      checks: [{ name: "types", run: "npx tsc --noEmit", minutes: 10 }],
    });
    checks.runImpl = async () => {
      delivery.changedFiles = ["a.txt", "untracked.txt"];
      return [{ name: "types", result: "pass", seconds: 1, tail: "ok" }];
    };
    await startWork(task);
    await waitUntil(() => runs.reviews(task.id).length > 0);
    const review = await reviewOf(task);
    await finishReview(review.runId!);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(runs.reviews(task.id)).toHaveLength(1);
    expect(delivery.merges).toHaveLength(1);
    const thread = await unit.tasks.wholeThread(task.id);
    const verdict = thread.find((row) => row.kind === "verdict");
    expect(verdict?.facts?.content).toBe("tree:a.txt,untracked.txt");
  });

  it("moving an in-review task while its review runs stops the review and frees the task", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    const workRun = await startWork(task);
    const review = await reviewOf(task);
    const moved = await flow.move(task.id, "blocked", { by: "person" });
    await drain();
    expect(moved.status).toBe("blocked");
    const after = await unit.tasks.get(task.id);
    expect(after.holder).toBeUndefined();
    expect(
      runs.calls.some(
        (call) => call.kind === "cancel" && call.runId === review.runId
      )
    ).toBe(true);
    runs.finish(review.runId!, { status: "cancelled" } as Partial<AgenticRunView>);
    await drain();
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.some((row) => row.kind === "verdict")).toBe(false);
    const retried = await flow.retry(task.id, { by: "person" });
    await drain();
    expect(retried.status).toBe("in_progress");
    expect(workRun).toBeTruthy();
  });

  it("moving an in-review task to in_progress while its review runs stops the review", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    const review = await reviewOf(task);
    const moved = await flow.move(task.id, "in_progress", { by: "person" });
    await drain();
    expect(moved.status).toBe("in_progress");
    expect(moved.holder).not.toBe(review.runId);
    expect(
      runs.calls.some(
        (call) => call.kind === "cancel" && call.runId === review.runId
      )
    ).toBe(true);
  });

  it("assigning a task while its review runs stops the review", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    const review = await reviewOf(task);
    const assigned = await flow.assign(
      task.id,
      { kind: "agent", agentProfileId: worker.id },
      { by: "person" }
    );
    await drain();
    expect(
      runs.calls.some(
        (call) => call.kind === "cancel" && call.runId === review.runId
      )
    ).toBe(true);
    expect(assigned.holder).not.toBe(review.runId);
    expect(assigned.status).toBe("in_progress");
  });

  it("a review whose run cannot be read is refused instead of reading freely", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    await startWork(task);
    const review = await reviewOf(task);
    const original = runs.get.bind(runs);
    runs.get = async (runId: string) => {
      if (runId === review.runId) throw new Error("run store gone");
      return original(runId);
    };
    try {
      await expect(flow.readsOnly(review.runId)).rejects.toThrow(
        "run store gone"
      );
    } finally {
      runs.get = original;
    }
  });

  it("a task of kind work is reviewed again with a new report", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat, { kind: "work" });
    const workRun = await startWork(task);
    await finishReview((await reviewOf(task)).runId!, {
      status: "done",
      content: "One.\nVERDICT: CHANGES - fix",
    });
    runs.finish(workRun, { status: "done", content: "Done again.\nSTATUS: DONE" });
    await drain();
    await waitUntil(() => runs.reviews(task.id).length === 2);
    expect(runs.reviews(task.id)).toHaveLength(2);
    const stored = await unit.tasks.get(task.id);
    expect(stored.waiting?.on).toBe("reviewer");
  });

  it("a reviewer that cannot start is a failed review", async () => {
    const teamId = await team();
    const leadChat = await leadSession(teamId);
    const task = await subtask(teamId, leadChat);
    let thrown = false;
    runs.throwOnStart = (request) => {
      if (request.role === "review" && !thrown) {
        thrown = true;
        return new Error("The reviewer was deleted");
      }
      return undefined;
    };
    await startWork(task);
    await waitUntil(() => runs.reviews(task.id).length === 1);
    const thread = await unit.tasks.wholeThread(task.id);
    const failed = thread.filter(
      (row) => row.kind === "verdict" && row.facts?.verdict === "failed"
    );
    expect(failed).toHaveLength(1);
    expect(failed[0].text).toBe("The reviewer was deleted");
    expect(failed[0].facts?.round).toBe(1);
    const stored = await unit.tasks.get(task.id);
    expect(stored.waiting).toEqual({
      on: "reviewer",
      who: reviewer.id,
      why: "Review, round 1",
    });
    expect(stored.holder).toBe(runs.reviews(task.id)[0].runId);
  });
});
