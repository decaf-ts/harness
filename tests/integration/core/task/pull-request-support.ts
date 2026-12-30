import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type {
  PullRequestProblem,
  PullRequestState,
  TaskDelivery,
  TaskPullRequest,
} from "../../../../src/backend/core/task/delivery";
import type {
  CheckResult,
  ChecksView,
} from "../../../../src/backend/core/task/checks/TaskChecksService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { PullRequestFollowService } from "../../../../src/backend/core/task/pull-request/PullRequestFollowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";

export const PR_URL = "https://github.com/o/r/pull/42";
export const PR_REF: TaskPullRequest = {
  host: "github.com",
  repository: "o/r",
  number: 42,
  url: PR_URL,
};

export function prState(
  overrides: Partial<PullRequestState> = {}
): PullRequestState {
  return {
    number: 42,
    url: PR_URL,
    state: "open",
    head: "head-1",
    base: "main",
    conflict: "no",
    checks: [],
    reviews: [],
    comments: [],
    ...overrides,
  };
}

export function passResult(name = "types", tail = "ok"): CheckResult {
  return { name, result: "pass", seconds: 1, tail };
}

export function failResult(name = "types", tail = "boom"): CheckResult {
  return { name, result: "fail", seconds: 1, tail };
}

export function storedChecks(
  checks: { name: string; run: string; minutes: number }[]
): ChecksView {
  return {
    workspaceId: "",
    source: "stored",
    setupMinutes: 30,
    checks,
  };
}

export class FakeSessions {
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

export class FakeRuns {
  calls: Array<Record<string, any>> = [];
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

  starts(): Array<Record<string, any>> {
    return this.calls.filter((call) => call.kind === "start");
  }

  workStarts(taskId?: string): Array<Record<string, any>> {
    return this.starts().filter(
      (call) =>
        call.request?.role !== "review" &&
        (taskId === undefined || call.taskId === taskId)
    );
  }
}

export class FakeAgents {
  turns: Array<{ sessionId: string; content: string; id: string }> = [];

  constructor(private readonly sessions: FakeSessions) {}

  async runTurn(sessionId: string, input: { content: string; id: string }) {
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

export class FakePullDelivery implements TaskDelivery {
  opens: Array<{ taskId: string; workspaceId: string; from?: string }> = [];
  merges: Array<Record<string, any>> = [];
  closes: Array<Record<string, any>> = [];
  updates: Array<Record<string, any>> = [];
  brings: Array<Record<string, any>> = [];
  logs: Array<{ ref: TaskPullRequest; job: string }> = [];
  pullRequests: Array<Record<string, any>> = [];
  states: Array<TaskPullRequest> = [];
  headValue = "head-1";
  snapshotValue = "tree-1";
  connected = true;
  presentValue = true;
  closeRemoved = true;
  closeWarning: string | undefined;
  pullRequestImpl: (request: Record<string, any>) => Promise<
    { ok: true; url: string; number: number } | { ok: false; reason: string }
  > = async (request) => {
    this.pullRequests.push({ ...request });
    return { ok: true, url: PR_URL, number: 42 };
  };
  stateImpl: (ref: TaskPullRequest) => Promise<
    { ok: true; state: PullRequestState } | { ok: false; reason: PullRequestProblem }
  > = async (ref) => {
    this.states.push(ref);
    return { ok: true, state: prState() };
  };
  updateImpl: (request: Record<string, any>) => Promise<
    | { ok: true; head: string; pushed: boolean }
    | { ok: false; reason: "behind" | "ended" | "refused"; detail: string }
  > = async (request) => {
    this.updates.push({ ...request });
    return { ok: true, head: this.headValue, pushed: true };
  };
  bringImpl: (request: Record<string, any>) => Promise<
    | { ok: true; changed: boolean }
    | { ok: false; reason: "conflict"; files: string[]; from: string }
    | { ok: false; reason: "no-remote" | "failed"; detail: string }
  > = async (request) => {
    this.brings.push({ ...request });
    return { ok: true, changed: false };
  };
  logImpl: (
    ref: TaskPullRequest,
    job: string
  ) => Promise<string | undefined> = async () => undefined;
  private counter = 0;

  async present(): Promise<boolean> {
    return this.presentValue;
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
    this.opens.push({ ...request });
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
      files: ["a.txt"],
      empty: false,
      bytes: 34,
    };
  }

  async merge(request: Record<string, any>) {
    this.merges.push({ ...request });
    return { ok: true as const, commit: `merge-${this.merges.length}` };
  }

  async close(
    worktree: { path: string },
    workspaceId: string,
    options?: { keepBranch?: true; pushed?: string }
  ) {
    this.closes.push({ path: worktree.path, workspaceId, ...(options ?? {}) });
    return {
      removed: this.closeRemoved,
      ...(this.closeWarning ? { warning: this.closeWarning } : {}),
    };
  }

  pullRequestRef?: Record<string, any>;
  async pullRequest(request: Record<string, any>) {
    this.pullRequestRef = request;
    return this.pullRequestImpl(request);
  }

  async pullRequestState(ref: TaskPullRequest) {
    if (!this.connected) return { ok: false as const, reason: "signed-out" as const };
    return this.stateImpl(ref);
  }

  async updatePullRequest(request: Record<string, any>) {
    return this.updateImpl(request);
  }

  async pullRequestLog(
    ref: TaskPullRequest,
    job: string
  ): Promise<string | undefined> {
    this.logs.push({ ref, job });
    return this.logImpl(ref, job);
  }

  async bring(request: Record<string, any>) {
    return this.bringImpl(request);
  }
}

export class FakeChecks {
  resolveImpl: () => ChecksView = () => ({
    workspaceId: "",
    source: "none",
    setupMinutes: 30,
    checks: [],
  });
  runQueue: Array<CheckResult[] | (() => Promise<CheckResult[]>)> = [];
  resolveCalls = 0;
  runCalls = 0;
  setupCalls = 0;

  async resolve(): Promise<ChecksView> {
    this.resolveCalls += 1;
    return this.resolveImpl();
  }

  async setup(): Promise<undefined> {
    this.setupCalls += 1;
    return undefined;
  }

  async run(
    folder: string,
    checks: readonly { name: string; run: string; minutes: number }[]
  ): Promise<CheckResult[]> {
    this.runCalls += 1;
    const next = this.runQueue.shift();
    if (typeof next === "function") return next();
    return (
      next ??
      checks.map((check) => ({
        name: check.name,
        result: "pass" as const,
        seconds: 1,
        tail: "ok",
      }))
    );
  }
}

export class PullRequestHarness {
  unit!: ScopingUnit;
  flow!: TaskFlowService;
  follow!: PullRequestFollowService;
  sessions = new FakeSessions();
  runs!: FakeRuns;
  agents!: FakeAgents;
  delivery = new FakePullDelivery();
  checks = new FakeChecks();
  profiles!: AgentProfileService;
  hierarchies!: AgentHierarchyService;
  lead: any;
  worker: any;
  reviewer: any;
  workspaceId!: string;
  private stop?: () => void;
  private disposeDelivery?: () => void;
  private stopFollow?: () => void;
  private teams = 0;

  async setup(prefix: string, options: { checks?: boolean; follow?: boolean } = {}): Promise<void> {
    this.unit = await bootScopingUnit(prefix);
    this.profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    this.lead = await this.profiles.create({
      name: "Lead Agent",
      persona: "Leads.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    this.worker = await this.profiles.create({
      name: "Worker One",
      persona: "Works.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    this.reviewer = await this.profiles.create({
      name: "Reviewer One",
      persona: "Reviews.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    this.hierarchies = new AgentHierarchyService();
    this.hierarchies.initialize({ profiles: this.profiles });
    this.workspaceId = await this.unit.newWorkspace("Pull request workspace");
    this.runs = new FakeRuns(this.sessions);
    this.agents = new FakeAgents(this.sessions);
    this.flow = new TaskFlowService();
    this.stop = this.flow.initialize({
      tasks: this.unit.tasks,
      runs: this.runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (this.profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (this.profiles.runtimeForRun as any)(id, place, ...args),
        list: async (...args: any[]) => (this.profiles.list as any)(...args),
      } as any,
      permissions: {
        approveAgentStart: async (
          mode: string | undefined,
          approve?: () => Promise<unknown>
        ) => {
          if ((mode === "auto" || mode === "full") && approve) await approve();
        },
      },
      sessions: this.sessions as any,
      agents: this.agents as any,
      hierarchies: this.hierarchies,
      ...(options.checks ? { checks: this.checks as any } : {}),
    });
    this.flow.configure({
      ...this.flow.settings(),
      afterMerge: "remove",
      followPullRequests: "fix",
      pullRequestSeconds: 30,
      checkMinutes: 5,
      stallMinutes: 20,
    });
    this.disposeDelivery = this.flow.useDelivery(this.delivery);
    this.hierarchies.useInUse((id, ...args) => this.flow.teamAtWork(id, ...args));
    if (options.follow) {
      this.follow = new PullRequestFollowService();
      this.stopFollow = this.follow.initialize({
        tasks: this.unit.tasks,
        flow: this.flow,
      });
    }
  }

  async dispose(): Promise<void> {
    this.stopFollow?.();
    this.disposeDelivery?.();
    this.stop?.();
    await this.unit.dispose();
  }

  disconnectDelivery(): void {
    this.disposeDelivery?.();
    this.disposeDelivery = undefined;
  }

  connectDelivery(): void {
    this.disposeDelivery = this.flow.useDelivery(this.delivery);
  }

  restartFollow(): void {
    this.stopFollow?.();
    this.follow = new PullRequestFollowService();
    this.stopFollow = this.follow.initialize({
      tasks: this.unit.tasks,
      flow: this.flow,
    });
  }

  async drain(): Promise<void> {
    for (let round = 0; round < 160; round += 1) {
      const pending = [...(this.flow as any).taskQueues.values()] as Promise<void>[];
      const wakes = [...(this.flow as any).wakeQueues.values()] as Promise<void>[];
      const choosing = (this.flow as any).choosing as Promise<void>;
      await Promise.all([...pending, ...wakes, choosing]);
      await new Promise((resolve) => setImmediate(resolve));
      const still = (this.flow as any).taskQueues as Map<string, Promise<void>>;
      const stillWakes = (this.flow as any).wakeQueues as Map<string, Promise<void>>;
      if (!still.size && !stillWakes.size && (this.flow as any).choosing === choosing) {
        return;
      }
    }
  }

  async waitUntil(check: () => Promise<boolean> | boolean): Promise<void> {
    for (let attempt = 0; attempt < 800; attempt += 1) {
      if (await check()) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
    throw new Error("condition never held");
  }

  async team(options: Record<string, any> = {}): Promise<string> {
    const created = await this.hierarchies.create({
      name: `PR Team ${++this.teams}`,
      rootAgentId: this.lead.id,
      reviewerAgentId: this.reviewer.id,
      nodes: [{ agentProfileId: this.worker.id, parentAgentProfileId: this.lead.id }],
      delivery: "pull-request",
      approveMain: "person",
      ...options,
    });
    return created.id;
  }

  async createTask(fields: Record<string, any>): Promise<TaskView> {
    const created = await this.unit.tasks.create({
      title: "Pull request task",
      status: "todo",
      kind: "code",
      workspaceId: this.workspaceId,
      worktrees: true,
      agentProfileId: this.lead.id,
      ...fields,
    });
    return this.unit.tasks.get(created.id);
  }

  /** Main code task in review with its folder of its own and a pull request. */
  async inReview(
    extra: Partial<TaskView> & Record<string, any> = {}
  ): Promise<TaskView> {
    const teamId = extra.teamId ?? (await this.team());
    const task = await this.createTask({
      status: "in_review",
      teamId,
      ...extra,
    });
    const worktree = extra.worktree ?? {
      path: `/wt/${task.id}`,
      branch: `wt/task-${task.id.slice(0, 8)}`,
      base: "main",
      baseCommit: "base-1",
      workspaceId: `wt-ws-${task.id}`,
    };
    await this.unit.tasks.settle(task.id, {
      teamId,
      worktree,
      branch: worktree.branch,
      ...(extra.afterMerge ? { afterMerge: extra.afterMerge } : {}),
      pullRequest: extra.pullRequest === undefined ? PR_REF : extra.pullRequest,
      waiting:
        extra.waiting ??
        (extra.pullRequest === null
          ? null
          : {
              on: "external" as const,
              who: "pull-request" as const,
              why: "Pull request #42 is open",
            }),
    } as any);
    return this.unit.tasks.get(task.id);
  }

  async thread(taskId: string): Promise<Array<Record<string, any>>> {
    return (await this.unit.tasks.wholeThread(taskId)) as any;
  }

  async task(taskId: string): Promise<TaskView> {
    return this.unit.tasks.get(taskId);
  }
}
