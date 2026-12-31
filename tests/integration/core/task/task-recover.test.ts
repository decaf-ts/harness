import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { CUT_TEXT } from "../../../../src/backend/core/task/wake";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface RunCall {
  kind: "start" | "continue" | "cancel";
  runId?: string;
  input?: Record<string, any>;
  request?: Record<string, any>;
}

class FakeSessions {
  sessions = new Map<string, Record<string, any>>();
  events = new Map<string, Array<{ type: string; payload: Record<string, any>; ts: number }>>();
  closing = false;
  turnRunning = new Set<string>();
  cancelledTurns: string[] = [];

  async createSession(session: Record<string, any>) {
    this.sessions.set(session.sessionId, { ...session });
    return session;
  }

  async getSession(id: string) {
    const session = this.sessions.get(id);
    if (!session) throw new SessionNotFoundError(`Session "${id}" was not found`);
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
      ts: event.ts,
    }));
  }

  async append(id: string, type: string, payload: Record<string, any>) {
    if (!this.sessions.has(id)) {
      throw new SessionNotFoundError(`Session "${id}" was not found`);
    }
    const list = this.events.get(id) ?? [];
    list.push({ type, payload, ts: Date.now() });
    this.events.set(id, list);
    return { type, payload };
  }

  isTurnRunning = (id: string): boolean => this.turnRunning.has(id);
  isClosing = (): boolean => this.closing;
  isDeleting = (): boolean => false;
  cancelRunningTurns = (id: string, reason?: string): void => {
    this.cancelledTurns.push(`${id}:${reason}`);
  };
}

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;
  busyUntilEnd: string | undefined;

  constructor(private readonly sessions: FakeSessions) {}

  private view(
    runId: string,
    request: Record<string, any>,
    turn = 1
  ): AgenticRunView {
    return {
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
      turn,
    } as AgenticRunView;
  }

  async start(request: Record<string, any>) {
    const runId = `agentic-${++this.counter}`;
    this.calls.push({ kind: "start", runId, request });
    await this.sessions.createSession({
      sessionId: runId,
      title: String(request.label ?? runId),
      model: "mock-model",
      agentProfileId: request.rootAgentId,
      ...(request.taskId ? { taskId: request.taskId, origin: "agentic" } : {}),
    });
    await this.sessions.append(runId, "agentic/run-start", {
      taskId: request.taskId,
      ...(request.role ? { role: request.role } : {}),
      session: { agentId: request.rootAgentId },
    });
    await this.sessions.append(runId, "turn/start", {
      inputId: request.messageId ?? `user-${runId}`,
    });
    await this.sessions.append(runId, "user/message", {
      id: request.messageId ?? `user-${runId}`,
      role: "user",
      content: String(request.prompt ?? ""),
    });
    const view = this.view(runId, request);
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>) {
    if (this.busyUntilEnd === runId) {
      const error = new Error("busy");
      (error as any).code = "BUSY";
      throw error;
    }
    const current = this.views.get(runId);
    if (!current) throw new Error(`unknown run ${runId}`);
    this.calls.push({ kind: "continue", runId, input });
    const history = this.sessions.events.get(runId) ?? [];
    const seq = history.length;
    await this.sessions.append(runId, "agentic/run-continue", {
      prompt: input.prompt,
    });
    await this.sessions.append(runId, "turn/start", {
      inputId: input.messageId,
    });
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
    void seq;
    this.views.set(runId, next);
    return next;
  }

  async cancel(runId: string, reason?: string) {
    const current = this.views.get(runId);
    const active = current?.status === "running";
    this.calls.push({ kind: "cancel", runId, request: { reason } });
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

  continues(runId?: string): RunCall[] {
    return this.calls.filter(
      (call) =>
        call.kind === "continue" &&
        (runId === undefined || call.runId === runId)
    );
  }

  starts(): RunCall[] {
    return this.calls.filter((call) => call.kind === "start");
  }
}

class FakeAgents {
  turns: Array<{ sessionId: string; content: string; id: string }> = [];
  partial = new Map<string, number>();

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
    await this.sessions.append(sessionId, "turn/start", { inputId: input.id });
    await this.sessions.append(sessionId, "user/message", {
      id: input.id,
      role: "user",
      content: input.content,
    });
    await this.sessions.append(sessionId, "turn/end", { status: "done" });
    options.onInputCommitted?.();
    return {};
  }

  partialText(sessionId: string) {
    const pieces = this.partial.get(sessionId);
    return pieces === undefined ? undefined : { stepId: "s", startSeq: 0, pieces, blocks: [] };
  }
}

class FakeDelivery implements TaskDelivery {
  mergedCalls = 0;
  mergedValue = false;
  presentValue = true;
  merges: Array<Record<string, any>> = [];
  closes: Array<Record<string, any>> = [];

  async present(): Promise<boolean> {
    return this.presentValue;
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
    return {
      path: `/wt/${request.taskId}`,
      branch: `wt/task-${request.taskId.slice(0, 8)}`,
      base: request.from ?? "main",
      baseCommit: "base-1",
      workspaceId: "wt-ws-1",
    };
  }
  async start(): Promise<string> {
    return "start-1";
  }
  async commitAll() {
    return { committed: false };
  }
  async snapshot(): Promise<string> {
    return "tree-1";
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
  async merged(): Promise<boolean> {
    this.mergedCalls += 1;
    return this.mergedValue;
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

interface RulesExtra {
  leadAgentId?: string;
  reviewerAgentId?: string;
  approveSubtasks?: "reviewer" | "person";
  reviewRounds?: number;
  delivery?: "merge" | "pull-request";
}

describe("TaskFlowService recovery after a start (fakes)", () => {
  let unit: ScopingUnit;
  let profiles: AgentProfileService;
  let sessions: FakeSessions;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let delivery: FakeDelivery;
  let flow: TaskFlowService;
  let workspaceId: string;
  let leadId: string;
  let workerId: string;
  let reviewerId: string;
  let rules: Map<string, any>;
  let sessionCounter = 0;

  beforeEach(async () => {
    sessionCounter = 0;
    rules = new Map();
    unit = await bootScopingUnit("harness-task-recover");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    leadId = (
      await profiles.create({
        name: "Lead Agent",
        persona: "Leads.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    workerId = (
      await profiles.create({
        name: "Worker One",
        persona: "Works.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    reviewerId = (
      await profiles.create({
        name: "Reviewer One",
        persona: "Reviews.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    workspaceId = await unit.newWorkspace("Recover workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    delivery = new FakeDelivery();
    flow = bootFlow();
  });

  function bootFlow(): TaskFlowService {
    const instance = new TaskFlowService();
    const hierarchies = {
      rulesOf: async (teamId: string) => rules.get(teamId),
      defaults: () => ({ tasksAtOnce: 3 }),
    };
    const dependencies = {
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        displayName: async (id: string, ...args: any[]) =>
          (profiles.displayName as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (profiles.runtimeForRun as any)(id, place, ...args),
        list: async (...args: any[]) => (profiles.list as any)(...args),
      } as any,
      sessions: sessions as any,
      agents: agents as any,
      hierarchies: hierarchies as any,
    };
    const dispose = instance.initialize(dependencies as any);
    instance.configure({
      ...instance.settings(),
      protectedBranches: "",
      stallMinutes: 10,
    } as any);
    const disposeD = instance.useDelivery(delivery);
    (instance as any).disposeForTest = () => {
      disposeD();
      dispose();
    };
    return instance;
  }

  function restart(): TaskFlowService {
    (flow as any).disposeForTest?.();
    return bootFlow();
  }

  function addTeam(
    teamId: string,
    extra: RulesExtra = {}
  ): any {
    const team = {
      teamId,
      leadAgentId: extra.leadAgentId ?? leadId,
      reviewerOf: () => extra.reviewerAgentId ?? reviewerId,
      onFailureOf: () => "requester",
      approveSubtasks: extra.approveSubtasks ?? "reviewer",
      approveMain: "person",
      reviewRounds: extra.reviewRounds ?? 2,
      reviewCriteria: "",
      tasksAtOnce: 3,
      delivery: extra.delivery ?? "merge",
      rules: "",
      under: () => [],
      above: () => undefined,
      members: () => [leadId, workerId, reviewerId],
      instructionsOf: () => undefined,
      positionOf: () => "worker",
      phasesOf: () => [],
    };
    rules.set(teamId, team);
    return team;
  }

  afterEach(async () => {
    try {
      (flow as any).disposeForTest?.();
    } catch {
      // already stopped by restart
    }
    await unit.dispose();
  });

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

  async function seedRun(
    runId: string,
    taskId: string | undefined,
    options: {
      status?: AgenticRunView["status"];
      content?: string;
      turn?: number;
      role?: "review";
      events?: Array<{ type: string; payload?: Record<string, any> }>;
      agentId?: string;
    } = {}
  ): Promise<AgenticRunView> {
    const turn = options.turn ?? 1;
    await sessions.createSession({
      sessionId: runId,
      title: runId,
      model: "mock-model",
      ...(taskId ? { taskId, origin: "agentic" } : {}),
    });
    for (const event of options.events ?? []) {
      await sessions.append(runId, event.type, event.payload ?? {});
    }
    const view = {
      runId,
      rootSessionId: runId,
      rootAgentId: options.agentId ?? workerId,
      status: options.status ?? "cancelled",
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
      ...(taskId ? { taskId } : {}),
      ...(options.role ? { role: options.role } : {}),
      ...(options.content !== undefined ? { content: options.content } : {}),
      turn,
    } as AgenticRunView;
    runs.views.set(runId, view);
    return view;
  }

  async function leadSession(teamId: string): Promise<string> {
    const sessionId = `lead-${++sessionCounter}`;
    await sessions.createSession({
      sessionId,
      title: "Lead",
      model: "mock-model",
      agentProfileId: leadId,
      workspaceId,
      orchestration: { teamId },
    });
    return sessionId;
  }

  it("a task stopped by a person stays stopped and its waiting messages are kept", async () => {
    const task = await createTask({
      title: "Stopped",
      status: "blocked",
      agentProfileId: workerId,
      kind: "work",
      workspaceId,
    });
    await seedRun("run-stopped-person", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-stopped-person",
      sessionId: "run-stopped-person",
      holder: "flow-old",
      stoppedBy: "person",
      waiting: { on: "person", who: "person", why: "Stopped by the person" },
    });
    for (const text of ["one", "two", "three"]) {
      await unit.tasks.say({
        taskId: task.id,
        kind: "message",
        author: "person",
        text,
      });
    }
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("blocked");
    expect(after.holder).toBeUndefined();
    expect(after.stoppedBy).toBe("person");
    expect(runs.calls).toHaveLength(0);
    await flow.message(task.id, { author: "person", text: "go on" });
    await drainQuiet();
    expect(runs.continues()).toHaveLength(1);
    const prompt = String(runs.continues()[0].input?.prompt);
    expect(prompt.startsWith("From the person: go on")).toBe(true);
    expect(prompt).toContain("- From the person: one");
    expect(prompt).toContain("- From the person: two");
    expect(prompt).toContain("- From the person: three");
  });

  it("what the lead said to an agent it stopped is told", async () => {
    const task = await createTask({
      title: "Stopped by agent",
      status: "blocked",
      agentProfileId: workerId,
      kind: "work",
      workspaceId,
    });
    await seedRun("run-stopped", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: { reason: "stop" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-stopped",
      sessionId: "run-stopped",
      holder: "flow-old",
      stoppedBy: "agent",
      waiting: { on: "agent", who: leadId, why: "Stopped: wait" },
    });
    await unit.tasks.say({
      taskId: task.id,
      kind: "message",
      author: leadId,
      text: "Fix the test",
    });
    await flow.recover();
    expect(runs.continues()).toHaveLength(1);
    expect(String(runs.continues()[0].input?.prompt)).toContain("Fix the test");
    const after = await unit.tasks.get(task.id);
    expect(after.holder).not.toBe("flow-old");
  });

  it("cancels a task whose task above was cancelled", async () => {
    const parent = await createTask({
      title: "Parent",
      status: "cancelled",
      kind: "work",
      workspaceId,
    });
    const child = await createTask({
      title: "Child",
      status: "todo",
      parentId: parent.id,
      kind: "work",
      workspaceId,
    });
    await flow.recover();
    expect((await unit.tasks.get(child.id)).status).toBe("cancelled");
  });

  it("leaves a task of a workflow alone", async () => {
    const task = await createTask({
      title: "Workflow",
      status: "in_progress",
      kind: "work",
      workspaceId,
    });
    await unit.tasks.settle(task.id, {
      workflowId: "workflow-1",
      holder: "flow-old",
    });
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_progress");
    expect(after.holder).toBe("flow-old");
    expect(runs.calls).toHaveLength(0);
  });

  it("waits for the person when the conversation of the run is gone", async () => {
    const task = await createTask({
      title: "Gone",
      status: "in_progress",
      agentProfileId: workerId,
      kind: "work",
      workspaceId,
    });
    await unit.tasks.settle(task.id, {
      runId: "run-gone",
      sessionId: "run-gone",
      holder: "flow-old",
    });
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("blocked");
    expect(after.runId).toBeUndefined();
    expect(after.sessionId).toBeUndefined();
    expect(after.holder).toBeUndefined();
    expect(after.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The conversation of this task is gone",
    });
  });

  it("goes on after a merge that happened, and asks again when it did not", async () => {
    const worktree = {
      path: "/wt/merge-task",
      branch: "wt/task-merge",
      base: "main",
      baseCommit: "base-1",
      workspaceId: "wt-ws-1",
    };
    const task = await createTask({
      title: "Merge",
      status: "in_review",
      agentProfileId: workerId,
      kind: "code",
      workspaceId,
      worktrees: true,
    });
    await unit.tasks.settle(task.id, { worktree });
    await unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: task.id,
      kind: "status",
      author: "program",
      text: "Merging",
      facts: { step: "merge", by: "program" },
    });
    delivery.mergedValue = true;
    await flow.recover();
    expect(delivery.mergedCalls).toBe(1);
    const merged = await unit.tasks.get(task.id);
    expect(merged.status).toBe("done");
    expect(delivery.closes).toHaveLength(1);
    expect(
      (await unit.tasks.wholeThread(task.id)).some((row) => row.kind === "merge")
    ).toBe(true);

    delivery.mergedValue = false;
    const second = await createTask({
      title: "Merge refused",
      status: "in_review",
      agentProfileId: workerId,
      kind: "code",
      workspaceId,
      worktrees: true,
    });
    await unit.tasks.settle(second.id, { worktree });
    await unit.tasks.say({
      taskId: second.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: second.id,
      kind: "status",
      author: "program",
      text: "Merging",
      facts: { step: "merge", by: "program" },
    });
    const before = delivery.merges.length;
    await flow.recover();
    expect(delivery.merges.length).toBe(before + 1);
    expect((await unit.tasks.get(second.id)).status).toBe("done");
  });

  it("keeps one folder-kept row when a restart lands after the keep decision", async () => {
    const worktree = {
      path: "/wt/kept-restart",
      branch: "wt/task-kept-restart",
      base: "main",
      baseCommit: "base-1",
      workspaceId: "wt-ws-1",
    };
    const task = await createTask({
      title: "Kept",
      status: "in_review",
      agentProfileId: workerId,
      kind: "code",
      workspaceId,
      worktrees: true,
    });
    await unit.tasks.settle(task.id, {
      worktree,
      holder: "merge-keep",
      afterMerge: "keep",
    });
    await unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: task.id,
      kind: "status",
      author: "program",
      text: "Merging",
      facts: { step: "merge", by: "program" },
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      id: `merge-${worktree.branch}`,
      taskId: task.id,
      kind: "merge",
      author: "program",
      text: "Merged into main",
      facts: {},
    });
    await unit.tasks.settle(task.id, { folderKept: "folder" });
    await unit.tasks.say({
      id: `folder-kept-${worktree.branch}`,
      taskId: task.id,
      kind: "status",
      author: "program",
      text: `The folder of this task is kept at ${worktree.path}`,
    });
    delivery.mergedValue = true;
    await flow.recover();
    const done = await unit.tasks.get(task.id);
    expect(done.status).toBe("done");
    expect(done.folderKept).toBe("folder");
    expect(delivery.closes).toHaveLength(0);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.filter(
        (row) =>
          row.kind === "status" &&
          row.text === `The folder of this task is kept at ${worktree.path}`
      )
    ).toHaveLength(1);
  });

  it("leaves a person's merge that did not happen for the person, and frees the holder", async () => {
    const worktree = {
      path: "/wt/refused",
      branch: "wt/task-refused",
      base: "main",
      baseCommit: "base-1",
      workspaceId: "wt-ws-1",
    };
    const task = await createTask({
      title: "Ready",
      status: "in_review",
      agentProfileId: workerId,
      kind: "code",
      workspaceId,
      worktrees: true,
    });
    await unit.tasks.settle(task.id, { worktree, holder: "merge-1" });
    await unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: task.id,
      kind: "status",
      author: "program",
      text: "Merging",
      facts: { step: "merge", by: "person" },
    });
    delivery.mergedValue = false;
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(delivery.mergedCalls).toBe(1);
    expect(delivery.merges).toHaveLength(0);
    expect(after.status).toBe("in_review");
    expect(after.holder).toBeUndefined();
  });

  it("finishes a merge whose folder is gone when the merge row was stored, and not when it was not", async () => {
    const worktree = {
      path: "/wt/gone",
      branch: "wt/task-gone",
      base: "main",
      baseCommit: "base-1",
      workspaceId: "wt-ws-1",
    };
    const task = await createTask({
      title: "Gone",
      status: "in_review",
      agentProfileId: workerId,
      kind: "code",
      workspaceId,
      worktrees: true,
    });
    await unit.tasks.settle(task.id, { worktree, holder: "merge-1" });
    await unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: task.id,
      kind: "status",
      author: "program",
      text: "Merging",
      facts: { step: "merge", by: "program" },
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      id: `merge-${worktree.branch}`,
      taskId: task.id,
      kind: "merge",
      author: "program",
      text: "Merged into main",
      facts: {},
    });
    delivery.presentValue = false;
    await flow.recover();
    expect(delivery.mergedCalls).toBe(0);
    expect(delivery.closes).toHaveLength(0);
    const done = await unit.tasks.get(task.id);
    expect(done.status).toBe("done");
    expect(done.holder).toBeUndefined();
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.filter((row) => row.kind === "merge")).toHaveLength(1);
    expect(thread.filter((row) => row.kind === "warning")).toHaveLength(0);

    const second = await createTask({
      title: "Gone without merge",
      status: "in_review",
      agentProfileId: workerId,
      kind: "code",
      workspaceId,
      worktrees: true,
    });
    await unit.tasks.settle(second.id, { worktree, holder: "merge-2" });
    await unit.tasks.say({
      taskId: second.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: second.id,
      kind: "status",
      author: "program",
      text: "Merging",
      facts: { step: "merge", by: "program" },
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: second.id,
      kind: "merge",
      author: "program",
      text: "Bringing main into the folder",
      facts: { bringIn: "main" },
    });
    await flow.recover();
    expect(delivery.mergedCalls).toBe(0);
    const waited = await unit.tasks.get(second.id);
    expect(waited.status).toBe("in_review");
    expect(waited.holder).toBeUndefined();
  });

  it("wakes an agent again for a question that never reached it", async () => {
    const teamId = "team-q";
    addTeam(teamId, { approveSubtasks: "reviewer" });
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const target = await createTask({
      title: "Target",
      status: "in_progress",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-target", target.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: target.id } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await unit.tasks.settle(target.id, {
      runId: "run-target",
      sessionId: "run-target",
      holder: (flow as any).newHolder(),
    });
    const asker = await createTask({
      title: "Asker",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await unit.tasks.say({
      id: "q-1",
      taskId: asker.id,
      kind: "question",
      author: workerId,
      text: "Which color?",
      question: { to: workerId, options: [{ label: "red" }, { label: "blue" }] },
    });
    await unit.tasks.settle(asker.id, {
      waiting: {
        on: "agent",
        who: workerId,
        why: "Which color?",
        messageId: "q-1",
      },
    });
    // Keep the target's run active so its own recovery skips it, but let the
    // question rule see it work and tell it the question again.
    await flow.recover();
    const tell = runs
      .continues("run-target")
      .find((call) => call.input?.messageId === "q-1-asked");
    expect(tell).toBeDefined();
    expect(String(tell!.input?.prompt)).toContain("Which color?");
  });

  it("redirects to the person a question the agent already saw but did not answer", async () => {
    const teamId = "team-q2";
    addTeam(teamId, { approveSubtasks: "reviewer" });
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const target = await createTask({
      title: "Target",
      status: "in_progress",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-target2", target.id, {
      status: "done",
      content: "Finished",
      events: [
        { type: "agentic/run-start", payload: { taskId: target.id } },
        { type: "turn/start", payload: { inputId: "q-2-asked" } },
        { type: "user/message", payload: { id: "q-2-asked", role: "user", content: "q" } },
        { type: "turn/end", payload: { status: "done" } },
      ],
    });
    await unit.tasks.settle(target.id, {
      runId: "run-target2",
      sessionId: "run-target2",
      holder: "flow-other",
    });
    const asker = await createTask({
      title: "Asker",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await unit.tasks.say({
      id: "q-2",
      taskId: asker.id,
      kind: "question",
      author: workerId,
      text: "Which color?",
      question: { to: workerId, options: [{ label: "red" }, { label: "blue" }] },
    });
    await unit.tasks.settle(asker.id, {
      waiting: { on: "agent", who: workerId, why: "Which color?", messageId: "q-2" },
    });
    await flow.recover();
    const after = await unit.tasks.get(asker.id);
    expect(after.waiting).toMatchObject({ on: "person", who: "person" });
    expect(
      (await unit.tasks.wholeThread(asker.id)).some(
        (row) =>
          row.kind === "status" &&
          row.text.includes("question goes to the person")
      )
    ).toBe(true);
  });

  it("tells a stored answer that never arrived", async () => {
    const task = await createTask({
      title: "Answer",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-answer", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-answer",
      sessionId: "run-answer",
      holder: "flow-old",
    });
    await unit.tasks.say({
      id: "q-answer",
      taskId: task.id,
      kind: "question",
      author: workerId,
      text: "Which color?",
      question: { to: "person", options: [{ label: "red" }], answer: "red" },
    });
    const answer = await unit.tasks.say({
      taskId: task.id,
      kind: "answer",
      author: "person",
      text: "red",
      facts: { question: "q-answer", option: "red" },
    });
    await flow.recover();
    const tell = runs
      .continues("run-answer")
      .find((call) => call.input?.messageId === `task-message-${answer.id}`);
    expect(tell).toBeDefined();
    expect(String(tell!.input?.prompt)).toContain("Answer to your question");
  });

  it("a finding that was stored and not told reaches the agent, and its round counts once", async () => {
    const teamId = "team-review";
    addTeam(teamId, { reviewRounds: 2 });
    const lead = await leadSession(teamId);
    const task = await createTask({
      title: "Reviewed",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: (
        await createTask({
          title: "Main",
          status: "done",
          kind: "work",
          teamId,
          agentProfileId: leadId,
          sessionId: lead,
          workspaceId,
        })
      ).id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-work", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await seedRun("run-review", task.id, {
      role: "review",
      status: "done",
      turn: 2,
      agentId: reviewerId,
      content: "VERDICT: CHANGES - fix it",
      events: [{ type: "agentic/run-start", payload: { taskId: task.id, role: "review" } }],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-work",
      sessionId: "run-work",
      holder: "run-review",
      rounds: 0,
      waiting: {
        on: "reviewer",
        who: reviewerId,
        why: "Review, round 1",
      },
    });
    await unit.tasks.say({
      id: "verdict-run-review-2",
      taskId: task.id,
      kind: "verdict",
      author: reviewerId,
      text: "VERDICT: CHANGES - fix it",
      facts: { verdict: "changes", round: 1, since: "base-1", sessionId: "run-review" },
    });
    await flow.recover();
    const tells = runs
      .continues("run-work")
      .filter((call) => call.input?.messageId === "task-message-verdict-run-review-2");
    expect(tells).toHaveLength(1);
    expect(String(tells[0].input?.prompt)).toContain("The reviewer asks for changes (round 1 of 2):");
    expect((await unit.tasks.get(task.id)).rounds).toBe(1);
    // A second recover over the same files does nothing more.
    const second = restart();
    await second.recover();
    expect(
      runs
        .continues("run-work")
        .filter((call) => call.input?.messageId === "task-message-verdict-run-review-2")
    ).toHaveLength(1);
    expect((await unit.tasks.get(task.id)).rounds).toBe(1);
  });

  it("approves a task from the verdict row that was already stored", async () => {
    const task = await createTask({
      title: "Approved",
      status: "in_review",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-review-ok", task.id, {
      role: "review",
      status: "done",
      turn: 1,
      agentId: reviewerId,
      content: "Looks good\nVERDICT: APPROVE",
      events: [{ type: "agentic/run-start", payload: { taskId: task.id, role: "review" } }],
    });
    await unit.tasks.settle(task.id, {
      holder: "run-review-ok",
      waiting: { on: "reviewer", who: reviewerId, why: "Review, round 1" },
    });
    await unit.tasks.say({
      id: "verdict-run-review-ok-1",
      taskId: task.id,
      kind: "verdict",
      author: reviewerId,
      text: "Looks good\nVERDICT: APPROVE",
      facts: { verdict: "approve", round: 1 },
    });
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_review");
    expect(after.waiting).toMatchObject({ on: "person", who: "person", why: "Ready for approval" });
    expect(after.holder).toBeUndefined();
  });

  it("starts a new review when the review was cut", async () => {
    const teamId = "team-cut-review";
    addTeam(teamId, { reviewRounds: 2 });
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const task = await createTask({
      title: "Review cut",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-work-2", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await seedRun("run-review-cut", task.id, {
      role: "review",
      status: "cancelled",
      turn: 1,
      agentId: reviewerId,
      events: [{ type: "agentic/run-start", payload: { taskId: task.id, role: "review" } }],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-work-2",
      sessionId: "run-work-2",
      holder: "run-review-cut",
      rounds: 0,
      waiting: { on: "reviewer", who: reviewerId, why: "Review, round 1" },
    });
    const before = runs.starts().length;
    await flow.recover();
    expect(runs.starts().length).toBe(before + 1);
    const started = runs.starts().at(-1)!;
    expect(started.request?.role).toBe("review");
    expect((await unit.tasks.get(task.id)).rounds).toBe(0);
  });

  it("continuously continues a cut run and waits for the person after two cuts", async () => {
    const task = await createTask({
      title: "Cut run",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-cut", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-cut",
      sessionId: "run-cut",
      holder: "flow-old",
    });
    await flow.recover();
    const continues = runs.continues("run-cut");
    expect(continues).toHaveLength(1);
    expect(continues[0].input?.prompt).toBe(CUT_TEXT);
    expect(continues[0].input?.messageId).toBe("task-cut-run-cut-1");
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.find((row) => row.id === "cut-run-cut-1")?.facts).toEqual({ cut: true });
    expect((await unit.tasks.get(task.id)).status).toBe("in_progress");

    // The second start: the continued turn also ended with the server stopping.
    const events = sessions.events.get("run-cut")!;
    events.length = 0;
    events.push(
      { type: "agentic/run-start", payload: { taskId: task.id }, ts: Date.now() },
      { type: "agentic/run-continue", payload: {}, ts: Date.now() },
      { type: "turn/start", payload: { inputId: "task-cut-run-cut-1" }, ts: Date.now() },
      { type: "user/message", payload: { id: "task-cut-run-cut-1", role: "user", content: CUT_TEXT }, ts: Date.now() }
    );
    await sessions.createSession({ sessionId: "run-cut", title: "x", model: "m" });
    await seedRun("run-cut", task.id, {
      status: "cancelled",
      turn: 2,
      events: [],
    });
    // restore the events cleared above (seedRun recreated the session row only)
    sessions.events.set("run-cut", events);
    await unit.tasks.settle(task.id, { attempts: 1, holder: "flow-old" });
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("blocked");
    expect(after.attempts).toBe(1);
    expect(after.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Stopped twice by a restart",
    });
    expect(runs.continues("run-cut")).toHaveLength(1);
  });

  it("a cut, a report, and a cut later continues again", async () => {
    const task = await createTask({
      title: "Cut twice later",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-later", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-later",
      sessionId: "run-later",
      holder: "flow-old",
    });
    await flow.recover();
    expect(runs.continues("run-later")).toHaveLength(1);
    // The turn that follows ends with a report, the task waits for approval.
    const history = sessions.events.get("run-later")!;
    history.push(
      { type: "turn/start", payload: { inputId: "task-cut-run-later-1" }, ts: Date.now() },
      { type: "user/message", payload: { id: "task-cut-run-later-1", role: "user", content: CUT_TEXT }, ts: Date.now() },
      { type: "turn/end", payload: { status: "done" }, ts: Date.now() }
    );
    await seedRun("run-later", task.id, {
      status: "done",
      turn: 2,
      content: "Done.\nSTATUS: DONE",
      events: [],
    });
    sessions.events.set("run-later", history);
    await unit.tasks.settle(task.id, { status: "in_progress", holder: "flow-old" });
    await flow.recover();
    expect((await unit.tasks.get(task.id)).status).toBe("in_review");
    expect(
      (await unit.tasks.wholeThread(task.id)).some((row) => row.kind === "report")
    ).toBe(true);
  });

  it("a message that never arrived is sent again with what it was asked", async () => {
    const task = await createTask({
      title: "Never arrived",
      description: "Build the thing",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-never", task.id, {
      status: "interrupted",
      events: [{ type: "agentic/run-start", payload: { taskId: task.id } }],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-never",
      sessionId: "run-never",
      holder: "flow-old",
    });
    await flow.recover();
    const call = runs.continues("run-never")[0];
    expect(call).toBeDefined();
    const prompt = String(call.input?.prompt);
    expect(prompt).toContain("Never arrived");
    expect(prompt.endsWith(CUT_TEXT)).toBe(true);
    expect(prompt.length).toBeGreaterThan(CUT_TEXT.length);
  });

  it("a run closed with the server is a cut, and leaves no report", async () => {
    const task = await createTask({
      title: "Closing",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    const view = await seedRun("run-close", task.id, {
      status: "cancelled",
      turn: 1,
      content: "partial",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-close",
      sessionId: "run-close",
      holder: "flow-old",
    });
    sessions.closing = true;
    await (flow as any).ended(view);
    const closing = await unit.tasks.get(task.id);
    expect(closing.holder).toBe("flow-old");
    expect(
      (await unit.tasks.wholeThread(task.id)).some((row) => row.kind === "report")
    ).toBe(false);
    sessions.closing = false;
    await flow.recover();
    expect(runs.continues("run-close")).toHaveLength(1);
  });

  it("starts again a task whose holder was taken before its run was stored", async () => {
    const task = await createTask({
      title: "Lost start",
      status: "todo",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await unit.tasks.settle(task.id, { holder: "flow-old" });
    await flow.recover();
    expect(runs.starts()).toHaveLength(1);
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_progress");
    expect(after.runId).toBeTruthy();
  });

  it("leaves a task started by this start alone", async () => {
    const task = await createTask({
      title: "Person start",
      status: "todo",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await flow.start(task.id, { by: "person" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const startsBefore = runs.starts().length;
    await flow.recover();
    expect(runs.starts().length).toBe(startsBefore);
    expect(runs.continues()).toHaveLength(0);
  });

  it("finishes a task whose run ended without storing its report", async () => {
    const task = await createTask({
      title: "Ended",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-ended", task.id, {
      status: "done",
      turn: 1,
      content: "Done.\nSTATUS: DONE",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "user/message", payload: { id: "u-1", role: "user", content: "go" } },
        { type: "turn/end", payload: { status: "done" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-ended",
      sessionId: "run-ended",
      holder: "flow-old",
    });
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_review");
    expect(after.waiting?.why).toBe("Ready for approval");
    expect(
      (await unit.tasks.wholeThread(task.id)).find(
        (row) => row.id === "report-run-ended-1"
      )
    ).toBeDefined();
  });

  it("delivers a wake that was due once and lets a lead cut before dividing the work go on", async () => {
    const teamId = "team-lead";
    addTeam(teamId);
    const lead = await leadSession(teamId);
    await sessions.append(lead, "turn/start", { inputId: "u-lead" });
    await sessions.append(lead, "user/message", {
      id: "u-lead",
      role: "user",
      content: "Do it",
    });
    const main = await createTask({
      title: "Main lead",
      status: "in_progress",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const sub = await createTask({
      title: "Sub",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
      notice: "due",
    });
    await unit.tasks.settle(sub.id, { notice: "due" });
    await flow.recover();
    // One turn for the cut lead, and the wake finds the lead at work and waits.
    const cutTurns = agents.turns.filter((turn) => turn.id.startsWith("task-cut-"));
    expect(cutTurns).toHaveLength(1);
    expect(cutTurns[0].content).toBe(CUT_TEXT);
    expect(cutTurns[0].sessionId).toBe(lead);
    // The wake was due; when the lead is not running it is delivered once.
    (flow as any).deps.sessions.isTurnRunning = () => false;
    await flow.wake(lead);
    const wakeTurns = agents.turns.filter((turn) => turn.id.startsWith("task-wake-"));
    expect(wakeTurns.length).toBeGreaterThanOrEqual(1);
    const count = wakeTurns.length;
    await flow.recover();
    expect(
      agents.turns.filter((turn) => turn.id.startsWith("task-wake-")).length
    ).toBe(count);
  });

  it("redirects to the person a question whose agent has no task to answer it", async () => {
    const teamId = "team-q3";
    addTeam(teamId, { approveSubtasks: "reviewer" });
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const asker = await createTask({
      title: "Asker",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await unit.tasks.say({
      id: "q-3",
      taskId: asker.id,
      kind: "question",
      author: workerId,
      text: "Which color?",
      question: { to: workerId, options: [{ label: "red" }] },
    });
    await unit.tasks.settle(asker.id, {
      waiting: {
        on: "agent",
        who: workerId,
        why: "Which color?",
        messageId: "q-3",
      },
    });
    await flow.recover();
    const after = await unit.tasks.get(asker.id);
    expect(after.waiting).toMatchObject({ on: "person", who: "person" });
  });

  it("leaves a task whose run belongs to no task alone", async () => {
    const task = await createTask({
      title: "Foreign run",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-foreign", undefined, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: {} },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-foreign",
      sessionId: "run-foreign",
      holder: "flow-old",
    });
    await flow.recover();
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_progress");
    expect(after.runId).toBe("run-foreign");
    expect(runs.calls).toHaveLength(0);
  });

  it("runs another review at once after a failed verdict, and waits for the person after three", async () => {
    const teamId = "team-failed";
    addTeam(teamId, { reviewRounds: 2 });
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const task = await createTask({
      title: "Review failed",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-work-f", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await seedRun("run-review-f", task.id, {
      role: "review",
      status: "done",
      turn: 1,
      agentId: reviewerId,
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id, role: "review" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-work-f",
      sessionId: "run-work-f",
      holder: "run-review-f",
      rounds: 1,
      waiting: { on: "reviewer", who: reviewerId, why: "Review, round 1" },
    });
    await unit.tasks.say({
      id: "verdict-run-review-f-1",
      taskId: task.id,
      kind: "verdict",
      author: reviewerId,
      text: "",
      facts: { verdict: "failed", round: 1 },
    });
    const before = runs.starts().length;
    await flow.recover();
    expect(runs.starts().length).toBe(before + 1);
    expect(runs.starts().at(-1)!.request?.role).toBe("review");

    const three = await createTask({
      title: "Review failed thrice",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-work-g", three.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: three.id } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await seedRun("run-review-g", three.id, {
      role: "review",
      status: "done",
      turn: 3,
      agentId: reviewerId,
      events: [
        { type: "agentic/run-start", payload: { taskId: three.id, role: "review" } },
      ],
    });
    await unit.tasks.settle(three.id, {
      runId: "run-work-g",
      sessionId: "run-work-g",
      holder: "run-review-g",
      rounds: 2,
      waiting: { on: "reviewer", who: reviewerId, why: "Review, round 3" },
    });
    await unit.tasks.say({
      id: "verdict-g-1",
      taskId: three.id,
      kind: "verdict",
      author: reviewerId,
      text: "",
      facts: { verdict: "failed", round: 1 },
    });
    await unit.tasks.say({
      id: "verdict-g-2",
      taskId: three.id,
      kind: "verdict",
      author: reviewerId,
      text: "",
      facts: { verdict: "failed", round: 2 },
    });
    await unit.tasks.say({
      id: "verdict-run-review-g-3",
      taskId: three.id,
      kind: "verdict",
      author: reviewerId,
      text: "",
      facts: { verdict: "failed", round: 3 },
    });
    const startsBefore = runs.starts().length;
    await flow.recover();
    expect(runs.starts().length).toBe(startsBefore);
    const after = await unit.tasks.get(three.id);
    expect(after.status).toBe("in_review");
    expect(after.holder).toBeUndefined();
    expect(after.waiting).toMatchObject({
      on: "person",
      who: "person",
      why: "The review failed 3 times",
    });
  });

  it("goes on with the checks from the report that was stored, or starts the task again", async () => {
    const task = await createTask({
      title: "Checks report",
      status: "in_review",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-checks", task.id, {
      status: "done",
      turn: 1,
      content: "Done.\nSTATUS: DONE",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/start", payload: { inputId: "u-1" } },
        { type: "turn/end", payload: { status: "done" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-checks",
      sessionId: "run-checks",
      holder: "checks-1",
      waiting: { on: "checks", who: "program", why: "Running the checks" },
    });
    await new Promise((resolve) => setTimeout(resolve, 3));
    await unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: workerId,
      text: "Done.\nSTATUS: DONE",
    });
    const before = runs.calls.length;
    await flow.recover();
    expect(runs.calls.length).toBe(before);
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_review");
    expect(after.waiting).toMatchObject({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    expect(after.holder).toBeUndefined();

    const second = await createTask({
      title: "Checks no report",
      status: "in_review",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-checks-2", second.id, {
      status: "done",
      turn: 1,
      events: [{ type: "agentic/run-start", payload: { taskId: second.id } }],
    });
    await unit.tasks.settle(second.id, {
      runId: "run-checks-2",
      sessionId: "run-checks-2",
      holder: "checks-2",
      waiting: { on: "checks", who: "program", why: "Running the checks" },
    });
    await flow.recover();
    expect(runs.continues("run-checks-2")).toHaveLength(1);
    const restarted = await unit.tasks.get(second.id);
    expect(restarted.status).toBe("in_progress");
    expect(restarted.holder).toBeTruthy();
  });

  it("lets a lead main task go on from a stored report when the program was working on it", async () => {
    const teamId = "team-lead-program";
    addTeam(teamId);
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "in_progress",
      kind: "work",
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    await unit.tasks.settle(main.id, {
      holder: "checks-lead",
      waiting: { on: "checks", who: "program", why: "Running the checks" },
    });
    await flow.recover();
    const after = await unit.tasks.get(main.id);
    expect(after.holder).toBeUndefined();
    expect(after.status).toBe("in_review");
    expect(after.waiting).toMatchObject({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
  });

  it("waits for the folder of its parent while the parent works, and approves once it ended", async () => {
    const teamId = "team-folder";
    const team = addTeam(teamId);
    team.tasksAtOnce = 0;
    const parent = await createTask({
      title: "Parent",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await seedRun("run-parent", parent.id, {
      status: "running",
      events: [{ type: "agentic/run-start", payload: { taskId: parent.id } }],
    });
    await unit.tasks.settle(parent.id, {
      runId: "run-parent",
      sessionId: "run-parent",
      holder: "flow-parent",
    });
    const child = await createTask({
      title: "Child folder wait",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: parent.id,
      requesterSessionId: "lead-folder",
      workspaceId,
    });
    await unit.tasks.settle(child.id, {
      waiting: { on: "folder", who: parent.id, why: "Waiting for the folder" },
    });
    await flow.recover();
    const waiting = await unit.tasks.get(child.id);
    expect(waiting.status).toBe("in_review");
    expect(waiting.holder).toBeUndefined();

    await unit.tasks.settle(parent.id, { holder: null });
    await sessions.append("run-parent", "turn/end", { status: "done" });
    runs.views.set("run-parent", {
      ...runs.views.get("run-parent")!,
      status: "done",
      content: "Done.\nSTATUS: DONE",
    });
    await flow.recover();
    expect((await unit.tasks.get(child.id)).status).toBe("done");
  });

  it("counts only the findings after the last reset row", async () => {
    const teamId = "team-review-reset";
    addTeam(teamId, { reviewRounds: 1 });
    const lead = await leadSession(teamId);
    const main = await createTask({
      title: "Main",
      status: "done",
      kind: "work",
      teamId,
      agentProfileId: leadId,
      sessionId: lead,
      workspaceId,
    });
    const task = await createTask({
      title: "Reviewed again",
      status: "in_review",
      kind: "work",
      teamId,
      agentProfileId: workerId,
      parentId: main.id,
      requesterSessionId: lead,
      workspaceId,
    });
    await seedRun("run-work-rr", task.id, {
      status: "cancelled",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id } },
        { type: "turn/end", payload: { status: "cancelled" } },
        { type: "agentic/cancel", payload: {} },
      ],
    });
    await seedRun("run-review-rr", task.id, {
      role: "review",
      status: "done",
      turn: 1,
      agentId: reviewerId,
      content: "VERDICT: CHANGES - again",
      events: [
        { type: "agentic/run-start", payload: { taskId: task.id, role: "review" } },
      ],
    });
    await unit.tasks.settle(task.id, {
      runId: "run-work-rr",
      sessionId: "run-work-rr",
      holder: "run-review-rr",
      rounds: 0,
      waiting: { on: "reviewer", who: reviewerId, why: "Review, round 1" },
    });
    await unit.tasks.say({
      id: "verdict-old",
      taskId: task.id,
      kind: "verdict",
      author: reviewerId,
      text: "VERDICT: CHANGES - old",
      facts: { verdict: "changes", round: 1, since: "base-1", sessionId: "run-review-old" },
    });
    await unit.tasks.say({
      taskId: task.id,
      kind: "message",
      author: "person",
      text: "Try again",
      facts: { roundsReset: true },
    });
    await unit.tasks.say({
      id: "verdict-run-review-rr-1",
      taskId: task.id,
      kind: "verdict",
      author: reviewerId,
      text: "VERDICT: CHANGES - again",
      facts: { verdict: "changes", round: 1, since: "base-1", sessionId: "run-review-rr" },
    });
    await flow.recover();
    await drainQuiet();
    const tells = runs
      .continues("run-work-rr")
      .filter((call) => call.input?.messageId === "task-message-verdict-run-review-rr-1");
    expect(tells).toHaveLength(1);
    expect(String(tells[0].input?.prompt)).toContain(
      "The reviewer asks for changes (round 1 of 1):"
    );
    expect((await unit.tasks.get(task.id)).rounds).toBe(1);
  });

  it("a second recover does nothing to a task that waits for the person", async () => {
    const task = await createTask({
      title: "Idle",
      status: "in_review",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await unit.tasks.settle(task.id, {
      waiting: { on: "person", who: "person", why: "Ready for approval" },
    });
    await flow.recover();
    const first = await unit.tasks.get(task.id);
    await flow.recover();
    const second = await unit.tasks.get(task.id);
    expect(runs.calls).toHaveLength(0);
    expect(second.revision).toBe(first.revision);
  });

  async function drainQuiet(): Promise<void> {
    for (let round = 0; round < 60; round += 1) {
      const pending = [
        ...((flow as any).taskQueues.values() as Iterable<Promise<void>>),
      ];
      const wakes = [
        ...((flow as any).wakeQueues.values() as Iterable<Promise<void>>),
      ];
      if (!pending.length && !wakes.length) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        const still = (flow as any).taskQueues as Map<string, Promise<void>>;
        if (!still.size) return;
      }
      await Promise.all([...pending, ...wakes]);
    }
  }
});
