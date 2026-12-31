import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to be rejected");
}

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

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>) {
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
    input: { content: string; id: string }
  ) {
    this.turns.push({ sessionId, content: input.content, id: input.id });
    await this.sessions.append(sessionId, "user/message", {
      id: input.id,
      role: "user",
      content: input.content,
    });
    await this.sessions.append(sessionId, "turn/end", { status: "running" });
    return {};
  }
}

class FakeDelivery implements TaskDelivery {
  merges: Array<Record<string, any>> = [];
  closes: Array<Record<string, any>> = [];
  pullRequests: Array<Record<string, any>> = [];
  headValue = "head-1";
  snapshotValue = "tree-1";
  changedFiles: string[] = ["a.txt"];
  private counter = 0;
  pullRequestImpl: (
    request: Record<string, any>
  ) => Promise<
    { ok: true; url: string; number: number } | { ok: false; reason: string }
  > = async (request) => {
    this.pullRequests.push({ ...request });
    return { ok: true, url: "https://example.invalid/o/r/pull/7", number: 7 };
  };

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
    return this.snapshotValue;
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

  async pullRequest(request: Record<string, any>) {
    return this.pullRequestImpl(request);
  }
}

describe("TaskFlowService with the person deciding (fakes)", () => {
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
  let workspaceId: string;
  let stop: () => void;
  let disposeDelivery: () => void;
  let sessionCounter = 0;

  beforeEach(async () => {
    sessionCounter = 0;
    unit = await bootScopingUnit("harness-task-decision");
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
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    workspaceId = await unit.newWorkspace("Decision workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    delivery = new FakeDelivery();
    flow = new TaskFlowService();
    stop = flow.initialize({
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
    });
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

  async function mainTask(teamId: string, extra: Record<string, any> = {}) {
    return createTask({
      title: "Main work",
      status: "todo",
      kind: "code",
      workspaceId,
      teamId,
      agentProfileId: lead.id,
      ...extra,
    });
  }

  it("review again starts the rounds again, and refuses with nothing to review", async () => {
    const teamId = await team({ approveMain: "person" });
    const main = await mainTask(teamId);
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    let stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting?.on).toBe("person");
    await unit.tasks.settle(main.id, { rounds: 2, attempts: 1 });
    const again = await flow.review(main.id, { by: "person" });
    await drain();
    stored = await unit.tasks.get(main.id);
    expect(again.status).toBe("in_review");
    expect(stored.rounds).toBe(0);
    expect(stored.attempts).toBe(0);
    expect(stored.holder).toBeTruthy();
    const thread = await unit.tasks.wholeThread(main.id);
    expect(
      thread.some(
        (row) =>
          row.kind === "status" &&
          row.text === "The person asked for another review"
      )
    ).toBe(true);
    expect(runs.reviews(main.id)).toHaveLength(2);
    expect(runs.reviews(main.id)[1].request?.role).toBe("review");
    await finishReview(runs.reviews(main.id)[1].runId!);
    delivery.changedFiles = [];
    const empty = await rejection(flow.review(main.id, { by: "person" }));
    expect(empty).toBeInstanceOf(TaskTransitionError);
    expect((empty as Error).message).toContain("There is nothing to review");
    const plain = await createTask({
      title: "Plain",
      status: "in_review",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
    });
    const noReviewer = await rejection(flow.review(plain.id, { by: "person" }));
    expect((noReviewer as Error).message).toContain("This task has no reviewer");
    const open = await createTask({
      title: "Open",
      status: "todo",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
    });
    const notReview = await rejection(flow.review(open.id, { by: "person" }));
    expect((notReview as Error).message).toContain("This task is not in review");
  });

  it("the thread is read by page", async () => {
    const task = await createTask({
      title: "Paged",
      status: "todo",
      kind: "work",
      workspaceId,
    });
    for (let index = 0; index < 120; index += 1) {
      await unit.tasks.say({
        taskId: task.id,
        kind: "message",
        author: "person",
        text: `row-${index}`,
      });
    }
    const all = await unit.tasks.wholeThread(task.id);
    expect(all).toHaveLength(120);
    const first = await unit.tasks.thread(task.id);
    expect(first.rows).toHaveLength(50);
    expect(first.more).toBe(true);
    expect(first.rows.map((row) => row.id)).toEqual(
      all.slice(-50).map((row) => row.id)
    );
    // A row that arrives between two pages is neither lost nor repeated.
    await unit.tasks.say({
      taskId: task.id,
      kind: "message",
      author: "person",
      text: "row-120",
    });
    const second = await unit.tasks.thread(task.id, {
      before: first.rows[0].id,
    });
    expect(second.rows).toHaveLength(50);
    expect(second.more).toBe(true);
    expect(second.rows.map((row) => row.id)).toEqual(
      all.slice(-100, -50).map((row) => row.id)
    );
    const third = await unit.tasks.thread(task.id, {
      before: second.rows[0].id,
    });
    expect(third.rows).toHaveLength(20);
    expect(third.more).toBe(false);
    expect(third.rows.map((row) => row.id)).toEqual(
      all.slice(0, 20).map((row) => row.id)
    );
    const ids = [...third.rows, ...second.rows, ...first.rows].map(
      (row) => row.id
    );
    expect(ids).toHaveLength(120);
    expect(new Set(ids).size).toBe(120);
    const fresh = await unit.tasks.thread(task.id);
    expect(fresh.rows).toHaveLength(50);
    expect(fresh.rows.some((row) => row.text === "row-120")).toBe(true);
    const badLimit = await rejection(unit.tasks.thread(task.id, { limit: 0 }));
    expect(badLimit).toBeInstanceOf(Error);
    expect((badLimit as Error).message).toContain("limit");
    const tooMany = await rejection(unit.tasks.thread(task.id, { limit: 201 }));
    expect((tooMany as Error).message).toContain("limit");
    const badBefore = await rejection(
      unit.tasks.thread(task.id, { before: "missing-row" })
    );
    expect((badBefore as Error).message).toContain("missing-row");
  });

  it("a main task with an open subtask is not approved, and names it", async () => {
    const teamId = await team({ approveMain: "person" });
    const main = await mainTask(teamId);
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    const child = await createTask({
      title: "Open piece",
      status: "todo",
      kind: "work",
      workspaceId,
      parentId: main.id,
    });
    const refused = await rejection(flow.approve(main.id, { by: "person" }));
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain("Still open: Open piece");
    expect((await unit.tasks.get(main.id)).status).toBe("in_review");
    await unit.tasks.transition(child.id, "cancelled");
    const approved = await flow.approve(main.id, { by: "person" });
    await drain();
    expect(approved.status).toBe("done");
  });

  it("a protected branch waits for the person also when the reviewer approved and the team lets it", async () => {
    const teamId = await team({ approveMain: "reviewer" });
    const main = await mainTask(teamId);
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    const stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The branch main is protected",
    });
    expect(delivery.merges).toHaveLength(0);
    const approved = await flow.approve(main.id, { by: "person" });
    await drain();
    expect(approved.status).toBe("done");
    expect(delivery.merges).toHaveLength(1);
  });

  it("changes asked reach the agent in the same conversation and start the rounds again", async () => {
    const teamId = await team({ reviewRounds: 0, approveMain: "person" });
    const main = await mainTask(teamId);
    const workRun = await startWork(main);
    await finishReview((await reviewOf(main)).runId!, {
      status: "done",
      content: "Not yet.\nVERDICT: CHANGES - missing tests",
    });
    let stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.on).toBe("person");
    await unit.tasks.settle(main.id, { rounds: 2, attempts: 2 });
    const continued = runs.continues().length;
    const updated = await flow.requestChanges(main.id, {
      by: "person",
      text: "Please add tests",
    });
    await drain();
    expect(updated.status).toBe("in_progress");
    stored = await unit.tasks.get(main.id);
    expect(stored.rounds).toBe(0);
    expect(stored.attempts).toBe(0);
    const thread = await unit.tasks.wholeThread(main.id);
    const row = [...thread]
      .reverse()
      .find((entry) => entry.kind === "message" && entry.author === "person");
    expect(row?.text).toBe("Please add tests");
    const sent = runs.continues().slice(continued);
    expect(sent).toHaveLength(1);
    expect(sent[0].runId).toBe(workRun);
    expect(String(sent[0].input?.prompt)).toBe(
      "The person asks for changes:\n\nPlease add tests"
    );
    expect(sent[0].input?.messageId).toBe(`task-message-${row?.id}`);
  });

  it("with no folder, approving merges nothing, and the next code task waits until then", async () => {
    const first = await createTask({
      title: "First",
      status: "todo",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
      worktrees: false,
    });
    const second = await createTask({
      title: "Second",
      status: "todo",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
      worktrees: false,
    });
    await startWork(first);
    expect((await unit.tasks.get(first.id)).status).toBe("in_review");
    await flow.start(second.id, { by: "person" });
    await drain();
    expect(runs.workStarts()).toHaveLength(1);
    expect((await unit.tasks.get(second.id)).waiting).toEqual({
      on: "folder",
      who: first.id,
      why: "First is using the folder",
    });
    const approved = await flow.approve(first.id, { by: "person" });
    await drain();
    expect(approved.status).toBe("done");
    expect(delivery.merges).toHaveLength(0);
    expect(delivery.closes).toHaveLength(0);
    await waitUntil(() => runs.workStarts().length === 2);
    await drain();
    expect((await unit.tasks.get(second.id)).status).toBe("in_progress");
  });

  it("a pull request keeps the branch and stores its address", async () => {
    const teamId = await team({
      delivery: "pull-request",
      approveMain: "person",
    });
    const main = await mainTask(teamId);
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    const before = await unit.tasks.get(main.id);
    const approved = await flow.approve(main.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(main.id);
    expect(approved.status).toBe("in_review");
    expect(stored.status).toBe("in_review");
    expect(stored.pullRequest).toEqual({
      host: "example.invalid",
      repository: "o/r",
      number: 7,
      url: "https://example.invalid/o/r/pull/7",
    });
    expect(stored.worktree).toEqual(before.worktree);
    expect(stored.branch).toEqual(before.branch);
    expect(delivery.merges).toHaveLength(0);
    expect(delivery.closes).toHaveLength(0);
    expect(delivery.pullRequests).toHaveLength(1);
    expect(delivery.pullRequests[0]).toMatchObject({
      path: before.worktree?.path,
      base: before.worktree?.base,
      title: main.title,
    });
    const thread = await unit.tasks.wholeThread(main.id);
    const row = [...thread].reverse().find((entry) => entry.kind === "merge");
    expect(row?.facts).toMatchObject({
      url: "https://example.invalid/o/r/pull/7",
      number: 7,
    });
  });

  it("a pull request refused keeps the task in review with the reason", async () => {
    const teamId = await team({
      delivery: "pull-request",
      approveMain: "person",
    });
    const main = await mainTask(teamId);
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    delivery.pullRequestImpl = async (request) => {
      delivery.pullRequests.push({ ...request });
      return { ok: false, reason: "gh-signed-out" };
    };
    const refused = await rejection(flow.approve(main.id, { by: "person" }));
    await drain();
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain("gh-signed-out");
    const stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "gh-signed-out",
    });
    expect(delivery.merges).toHaveLength(0);
  });

  it("a pull request goes to the base of the task, not to the default branch", async () => {
    const teamId = await team({
      delivery: "pull-request",
      approveMain: "person",
    });
    const main = await mainTask(teamId);
    await unit.tasks.settle(main.id, {
      worktree: {
        path: "/wt/main-custom",
        branch: "wt/task-main-custom",
        base: "release/1.0",
        baseCommit: "base-1",
        workspaceId: "wt-ws-main",
      },
      branch: "wt/task-main-custom",
    });
    await startWork(main);
    await finishReview((await reviewOf(main)).runId!);
    await flow.approve(main.id, { by: "person" });
    await drain();
    expect(delivery.pullRequests).toHaveLength(1);
    expect(delivery.pullRequests[0].base).toBe("release/1.0");
  });

  it("a task at rest does not hold the folder from its own subtasks", async () => {
    const main = await createTask({
      title: "Main at rest",
      status: "in_progress",
      kind: "code",
      workspaceId,
      worktrees: false,
      agentProfileId: lead.id,
    });
    const sub = await createTask({
      title: "Sub",
      status: "todo",
      kind: "code",
      workspaceId,
      worktrees: false,
      parentId: main.id,
      agentProfileId: worker.id,
    });
    await flow.start(sub.id, { by: "person" });
    await drain();
    expect(runs.workStarts(sub.id)).toHaveLength(1);
    const storedSub = await unit.tasks.get(sub.id);
    const storedMain = await unit.tasks.get(main.id);
    expect(storedSub.status).toBe("in_progress");
    expect(storedMain.worktree?.baseCommit).toBe(
      storedSub.worktree?.baseCommit
    );
    expect(storedMain.worktree?.workspaceId).toBe(workspaceId);
  });

  it("a card at its checks, at its review or with a question is not approved, by the button and by the drag", async () => {
    const atChecks = await createTask({
      title: "At checks",
      status: "in_review",
      kind: "work",
      workspaceId,
    });
    await unit.tasks.settle(atChecks.id, { holder: "checks-1" });
    const atReview = await createTask({
      title: "At review",
      status: "in_review",
      kind: "work",
      workspaceId,
    });
    await unit.tasks.settle(atReview.id, { holder: "agentic-9" });
    const withQuestion = await createTask({
      title: "Asking",
      status: "in_review",
      kind: "work",
      workspaceId,
    });
    await unit.tasks.settle(withQuestion.id, {
      waiting: {
        on: "agent",
        who: worker.id,
        why: "Need an answer",
        messageId: "question-1",
      },
    });
    for (const task of [atChecks, atReview]) {
      const button = await rejection(flow.approve(task.id, { by: "person" }));
      expect(button).toBeInstanceOf(TaskTransitionError);
      expect((button as Error).message).toContain(
        "The program is still checking this task"
      );
      const drag = await rejection(
        flow.move(task.id, "done", { by: "person" })
      );
      expect(drag).toBeInstanceOf(TaskTransitionError);
      expect((drag as Error).message).toContain(
        "The program is still checking this task"
      );
    }
    const answer = await rejection(
      flow.approve(withQuestion.id, { by: "person" })
    );
    expect(answer).toBeInstanceOf(TaskTransitionError);
    expect((answer as Error).message).toContain("It waits for an answer");
    const answerDrag = await rejection(
      flow.move(withQuestion.id, "done", { by: "person" })
    );
    expect(answerDrag).toBeInstanceOf(TaskTransitionError);
    expect((answerDrag as Error).message).toContain("It waits for an answer");
    for (const task of [atChecks, atReview, withQuestion]) {
      expect((await unit.tasks.get(task.id)).status).toBe("in_review");
    }
  });

  it("the evidence of a check has its run", async () => {
    const task = await createTask({
      title: "Evidence run",
      status: "in_review",
      kind: "code",
      workspaceId,
    });
    await unit.tasks.say({
      taskId: task.id,
      kind: "check",
      author: "program",
      text: "tail",
      facts: { name: "types", result: "fail", seconds: 2, run: "run-1" },
    });
    await unit.tasks.say({
      taskId: task.id,
      kind: "check",
      author: "program",
      text: "old",
      facts: { name: "lint", result: "pass", seconds: 1 },
    });
    const evidence = await flow.evidence(task.id);
    expect(evidence.checks).toEqual([
      { name: "types", result: "fail", seconds: 2, tail: "tail", run: "run-1" },
      { name: "lint", result: "pass", seconds: 1, tail: "old" },
    ]);
  });
});
