import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import type {
  CheckResult,
  ChecksView,
} from "../../../../src/backend/core/task/checks/TaskChecksService";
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
  cancelRunningTurns = (): void => undefined;
}

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>, ..._args: any[]) {
    const runId = `run-${++this.counter}`;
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
      turn: 1,
    };
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>, ..._args: any[]) {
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

  async cancel(runId: string, reason?: string, ..._args: any[]) {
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
}

class FakeDelivery implements TaskDelivery {
  opens: Array<{ taskId: string; workspaceId: string; from?: string }> = [];
  merges: Array<Record<string, any>> = [];
  closes: Array<Record<string, any>> = [];
  changedFiles: string[] = ["a.txt"];
  commitQueue: Array<Record<string, any>> = [];
  private counter = 0;

  async present(): Promise<boolean> {
    return true;
  }

  async head(): Promise<string> {
    return "head";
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
    return this.commitQueue.shift() ?? { committed: false };
  }

  async snapshot(): Promise<string> {
    return "tree";
  }

  async changes() {
    return {
      patch: "",
      stat: "",
      files: [...this.changedFiles],
      empty: this.changedFiles.length === 0,
      bytes: 3,
    };
  }

  async merge(request: Record<string, any>) {
    this.merges.push({ ...request });
    return { ok: true, commit: `merge-${this.merges.length}` };
  }

  async close(worktree: { path: string }, workspaceId: string) {
    this.closes.push({ path: worktree.path, workspaceId });
    return { removed: true };
  }
}

interface SetupCall {
  view: ChecksView;
  folder: string;
  context: { signal?: AbortSignal; sessionId: string };
}

interface RunCallChecks {
  folder: string;
  checks: readonly { name: string; run: string; minutes: number }[];
  context: { signal?: AbortSignal; sessionId: string };
}

type Deferred<T> = {
  promise: Promise<T>;
  resolve(value: T): void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

class FakeChecks {
  resolveImpl: (
    workspaceId: string,
    folder: string,
    approved?: readonly string[]
  ) => ChecksView | Promise<ChecksView> = () => ({
    workspaceId: "",
    source: "none",
    setupMinutes: 30,
    checks: [],
  });
  resolveCalls: Array<{
    workspaceId: string;
    folder: string;
    approved?: readonly string[];
  }> = [];
  setupCalls: SetupCall[] = [];
  runCalls: RunCallChecks[] = [];
  approveCalls: Array<{ workspaceId: string; hash: string }> = [];
  setupQueue: Array<
    CheckResult | undefined | (() => Promise<CheckResult | undefined>)
  > = [];
  runQueue: Array<CheckResult[] | (() => Promise<CheckResult[]>)> = [];
  events: string[] = [];

  async resolve(
    workspaceId: string,
    folder: string,
    approved?: readonly string[]
  ): Promise<ChecksView> {
    this.resolveCalls.push({ workspaceId, folder, approved });
    return this.resolveImpl(workspaceId, folder, approved);
  }

  async setup(
    view: ChecksView,
    folder: string,
    context: { signal?: AbortSignal; sessionId: string }
  ): Promise<CheckResult | undefined> {
    this.setupCalls.push({ view, folder, context });
    this.events.push("setup");
    const next = this.setupQueue.shift();
    if (typeof next === "function") return next();
    return next;
  }

  async run(
    folder: string,
    checks: readonly { name: string; run: string; minutes: number }[],
    context: { signal?: AbortSignal; sessionId: string }
  ): Promise<CheckResult[]> {
    this.runCalls.push({ folder, checks, context });
    this.events.push("checks");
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

  async approveFile(workspaceId: string, hash: string): Promise<ChecksView> {
    this.approveCalls.push({ workspaceId, hash });
    return this.resolveImpl(workspaceId, "", undefined);
  }
}

function passResult(name = "types", tail = "ok"): CheckResult {
  return { name, result: "pass", seconds: 1, tail };
}

function failResult(name = "types", tail = "boom"): CheckResult {
  return { name, result: "fail", seconds: 1, tail };
}

function storedChecks(
  checks: { name: string; run: string; minutes: number }[],
  setup?: string
): ChecksView {
  return {
    workspaceId: "",
    source: "stored",
    ...(setup ? { setup } : {}),
    setupMinutes: 30,
    checks,
  };
}

describe("TaskFlowService with the checks (fake checks)", () => {
  let unit: ScopingUnit;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let sessions: FakeSessions;
  let delivery: FakeDelivery;
  let checks: FakeChecks;
  let agentId: string;
  let workspaceId: string;
  let stop: () => void;
  let disposeDelivery: () => void;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-checks-flow");
    const profiles = Service.get<AgentProfileService>(
      "harness-agent-profiles"
    );
    const agent = await profiles.create({
      name: "Worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    agentId = agent.id;
    workspaceId = await unit.newWorkspace("Checks flow workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    delivery = new FakeDelivery();
    checks = new FakeChecks();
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
      checks: checks as any,
    });
    disposeDelivery = flow.useDelivery(delivery);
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

  async function codeTask(extra: Record<string, any> = {}): Promise<TaskView> {
    return unit.tasks.create({
      title: "Code task",
      status: "todo",
      kind: "code",
      workspaceId,
      worktrees: true,
      agentProfileId: agentId,
      ...extra,
    });
  }

  async function startTask(task: TaskView): Promise<void> {
    await flow.start(task.id, { by: "person" });
    await drain();
  }

  async function finishRun(
    runId: string,
    content = "Done.\nSTATUS: DONE"
  ): Promise<void> {
    runs.finish(runId, { status: "done", content });
    await drain();
  }

  it("the agent starts only after the setup", async () => {
    const task = await codeTask();
    const gate = deferred<CheckResult>();
    checks.setupQueue.push(() => gate.promise);
    await flow.start(task.id, { by: "person" });
    await waitUntil(() => checks.setupCalls.length === 1);
    await drain();
    expect(runs.starts()).toHaveLength(0);
    const waiting = await unit.tasks.get(task.id);
    expect(waiting.holder?.startsWith("checks-")).toBe(true);
    expect(waiting.waiting).toEqual({
      on: "folder",
      who: "program",
      why: "Preparing the folder",
    });
    gate.resolve(passResult("setup", "installed"));
    await waitUntil(() => runs.starts().length === 1);
    await drain();
    const started = await unit.tasks.get(task.id);
    expect(started.status).toBe("in_progress");
    expect(started.holder?.startsWith("flow-")).toBe(true);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) =>
          row.kind === "check" &&
          row.facts?.name === "setup" &&
          row.facts?.result === "pass"
      )
    ).toBe(true);
  });

  it("a failed setup keeps the agent from starting and Retry runs it again", async () => {
    const task = await codeTask();
    checks.setupQueue.push(failResult("setup", "install failed"), passResult("setup"));
    await startTask(task);
    expect(runs.starts()).toHaveLength(0);
    const blocked = await unit.tasks.get(task.id);
    expect(blocked.status).toBe("blocked");
    expect(blocked.waiting).toEqual({
      on: "folder",
      who: "person",
      why: "The setup of the folder failed",
    });
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) =>
          row.kind === "check" &&
          row.facts?.name === "setup" &&
          row.facts?.result === "fail" &&
          row.text === "install failed"
      )
    ).toBe(true);
    await flow.retry(task.id, { by: "person" });
    await drain();
    expect(checks.setupCalls).toHaveLength(2);
    expect(runs.starts()).toHaveLength(1);
  });

  it("a failed check goes back to the agent, three times at most", async () => {
    const task = await codeTask();
    await startTask(task);
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    checks.runQueue.push(
      [failResult("types", "Type error line")],
      [failResult("types", "Type error line")],
      [failResult("types", "Type error line")]
    );
    await finishRun("run-1");
    let stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.attempts).toBe(1);
    expect(runs.continues()).toHaveLength(1);
    expect(String(runs.continues()[0]!.input?.prompt)).toContain(
      "These checks failed. Fix the cause, never the check."
    );
    expect(String(runs.continues()[0]!.input?.prompt)).toContain(
      "types (fail):\nType error line"
    );
    await finishRun("run-1");
    stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.attempts).toBe(2);
    expect(runs.continues()).toHaveLength(2);
    await finishRun("run-1");
    stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.attempts).toBe(3);
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Failed 3 times: Checks failed: types",
    });
    expect(runs.continues()).toHaveLength(2);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.filter((row) => row.kind === "check")).toHaveLength(3);
  });

  it("a done with failed checks does not start the count again", async () => {
    const task = await codeTask();
    await startTask(task);
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    checks.runQueue.push([failResult()], [failResult()]);
    await finishRun("run-1");
    expect((await unit.tasks.get(task.id)).attempts).toBe(1);
    await finishRun("run-1");
    const stored = await unit.tasks.get(task.id);
    expect(stored.attempts).toBe(2);
    expect(stored.status).toBe("in_progress");
  });

  it("passes and goes on", async () => {
    const task = await codeTask();
    await startTask(task);
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    checks.runQueue.push([passResult("types", "no errors")]);
    await finishRun("run-1");
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    expect(stored.attempts).toBe(0);
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    const thread = await unit.tasks.wholeThread(task.id);
    const row = thread.find((entry) => entry.kind === "check");
    expect(row?.author).toBe("program");
    expect(row?.text).toBe("no errors");
    expect(row?.facts).toEqual({ name: "types", result: "pass", seconds: 1 });
  });

  it("the thread of a check has the id of its run", async () => {
    const task = await codeTask();
    checks.setupQueue.push({
      ...passResult("setup", "installed"),
      runId: "setup-run",
    } as CheckResult);
    await startTask(task);
    let thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.find(
        (row) => row.kind === "check" && row.facts?.name === "setup"
      )?.facts
    ).toMatchObject({ name: "setup", result: "pass", run: "setup-run" });
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    checks.runQueue.push([
      { ...passResult("types", "no errors"), runId: "check-run" } as CheckResult,
    ]);
    await finishRun("run-1");
    thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.find(
        (row) => row.kind === "check" && row.facts?.name === "types"
      )?.facts
    ).toEqual({
      name: "types",
      result: "pass",
      seconds: 1,
      run: "check-run",
    });
  });

  it("a task with no change and a task that is not code run none", async () => {
    delivery.changedFiles = [];
    const code = await codeTask();
    await startTask(code);
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    await finishRun("run-1");
    expect(checks.runCalls).toHaveLength(0);
    const unchanged = await unit.tasks.get(code.id);
    expect(unchanged.status).toBe("blocked");
    expect(unchanged.waiting?.why).toBe("No change was made");

    const work = await unit.tasks.create({
      title: "Writing task",
      status: "todo",
      kind: "work",
      workspaceId,
      agentProfileId: agentId,
    });
    await flow.start(work.id, { by: "person" });
    await drain();
    const run = runs.starts()[1]!.runId!;
    await finishRun(run);
    expect(checks.runCalls).toHaveLength(0);
    expect((await unit.tasks.get(work.id)).status).toBe("in_review");
  });

  it("cancel stops the checks and does not wait for them", async () => {
    const task = await codeTask();
    await startTask(task);
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    let signal: AbortSignal | undefined;
    checks.runQueue.push(
      () =>
        new Promise<CheckResult[]>((_resolve) => {
          signal = checks.runCalls[checks.runCalls.length - 1]!.context.signal;
        })
    );
    runs.finish("run-1", { status: "done", content: "Done.\nSTATUS: DONE" });
    await waitUntil(() => checks.runCalls.length === 1);
    await drain();
    const cancelled = await flow.cancel(task.id, { by: "person" });
    expect(cancelled.status).toBe("cancelled");
    expect(signal?.aborted).toBe(true);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("cancelled");
    expect(stored.holder).toBeUndefined();
  });

  it("a message during the checks waits for their end", async () => {
    const task = await codeTask();
    await startTask(task);
    checks.resolveImpl = () =>
      storedChecks([{ name: "types", run: "npx tsc --noEmit", minutes: 10 }]);
    const gate = deferred<CheckResult[]>();
    checks.runQueue.push(() => gate.promise);
    runs.finish("run-1", { status: "done", content: "Done.\nSTATUS: DONE" });
    await waitUntil(() => checks.runCalls.length === 1);
    await drain();
    const { row, delivered } = await flow.message(task.id, {
      author: "person",
      text: "Also fix the docs",
    });
    expect(delivered).toBe("when its turn ends");
    expect(runs.continues()).toHaveLength(0);
    gate.resolve([failResult("types", "Type error line")]);
    await drain();
    expect(runs.continues()).toHaveLength(1);
    const prompt = String(runs.continues()[0]!.input?.prompt);
    expect(prompt).toContain("Also fix the docs");
    expect(prompt).toContain("These checks failed. Fix the cause, never the check.");
    expect(String(runs.continues()[0]!.input?.messageId)).toBe(
      `task-message-${(await unit.tasks.wholeThread(task.id)).filter((entry) => entry.kind === "check").pop()!.id}`
    );
    expect(row.text).toBe("Also fix the docs");
    expect((await unit.tasks.get(task.id)).status).toBe("in_progress");
  });

  it("the folder of the main task is prepared before its checks", async () => {
    const task = await codeTask();
    await startTask(task);
    expect(checks.setupCalls).toHaveLength(1);
    expect(checks.runCalls).toHaveLength(0);
    checks.resolveImpl = () =>
      storedChecks(
        [{ name: "types", run: "npx tsc --noEmit", minutes: 10 }],
        "npm ci"
      );
    const gate = deferred<CheckResult>();
    checks.setupQueue.push(() => gate.promise);
    checks.runQueue.push([passResult()]);
    runs.finish("run-1", { status: "done", content: "Done.\nSTATUS: DONE" });
    await waitUntil(() => checks.setupCalls.length === 2);
    await drain();
    expect(checks.runCalls).toHaveLength(0);
    const waiting = await unit.tasks.get(task.id);
    expect(waiting.waiting).toEqual({
      on: "folder",
      who: "program",
      why: "Preparing the folder",
    });
    expect(checks.setupCalls[1]!.folder).toBe(waiting.worktree?.path);
    gate.resolve(passResult("setup", "installed"));
    await waitUntil(() => checks.runCalls.length === 1);
    await drain();
    expect(checks.events.slice(-2)).toEqual(["setup", "checks"]);
    const thread = await unit.tasks.wholeThread(task.id);
    const setupRow = thread.findIndex(
      (row) => row.kind === "check" && row.facts?.name === "setup"
    );
    const checkRow = thread.findIndex(
      (row) => row.kind === "check" && row.facts?.name === "types"
    );
    expect(setupRow).toBeGreaterThanOrEqual(0);
    expect(checkRow).toBeGreaterThan(setupRow);
    expect((await unit.tasks.get(task.id)).status).toBe("in_review");
  });

  it("a file changed by a task is approved for its request only", async () => {
    const workspaceHash = "ws-hash";
    let workspaceApproved: string | undefined = "ws-hash";
    const folderHashes = new Map<string, string>();
    checks.resolveImpl = async (workspaceId, folder, approved = []) => {
      const hash = folderHashes.get(folder) ?? workspaceHash;
      const approvedFlag =
        hash === workspaceApproved || approved.includes(hash);
      const body = [{ name: "types", run: "echo ok", minutes: 1 }];
      return {
        workspaceId,
        source: "file",
        setupMinutes: 30,
        checks: approvedFlag ? body : [],
        file: { hash, approved: approvedFlag, checks: body },
      };
    };
    checks.approveFile = async (workspaceId, hash) => {
      checks.approveCalls.push({ workspaceId, hash });
      workspaceApproved = hash;
      return checks.resolveImpl(workspaceId, "", undefined);
    };
    const main = await codeTask({ title: "Main one" });
    await startTask(main);
    const sub = await codeTask({ title: "Sub one", parentId: main.id });
    await startTask(sub);
    const other = await codeTask({ title: "Main two" });
    await startTask(other);
    const subFolder = (await unit.tasks.get(sub.id)).worktree!.path;
    const otherFolder = (await unit.tasks.get(other.id)).worktree!.path;
    folderHashes.set(subFolder, "task-hash");
    folderHashes.set(otherFolder, "task-hash");
    await flow.approveChecks(sub.id, "task-hash");
    expect(checks.approveCalls).toHaveLength(0);
    expect(workspaceApproved).toBe("ws-hash");
    const forSub = await flow.taskChecks(sub.id);
    expect(forSub.file?.approved).toBe(true);
    expect(forSub.checks).toHaveLength(1);
    const forOther = await flow.taskChecks(other.id);
    expect(forOther.file?.hash).toBe("task-hash");
    expect(forOther.file?.approved).toBe(false);
    expect(forOther.checks).toEqual([]);
    const mainThread = await unit.tasks.wholeThread(main.id);
    expect(
      mainThread.some(
        (row) =>
          row.kind === "status" && row.facts?.checksHash === "task-hash"
      )
    ).toBe(true);

    folderHashes.set(otherFolder, "ws-hash");
    await flow.approveChecks(other.id, "ws-hash");
    expect(checks.approveCalls).toEqual([
      { workspaceId, hash: "ws-hash" },
    ]);
  });

  it("the request names the checks", async () => {
    checks.resolveImpl = () =>
      storedChecks([
        { name: "types", run: "npx tsc --noEmit", minutes: 10 },
        { name: "lint", run: "npm run lint", minutes: 5 },
      ]);
    const two = await codeTask({ title: "Two checks" });
    await startTask(two);
    expect(String(runs.starts()[0]!.request?.prompt)).toContain(
      "When you say you are done, the program runs these checks in this folder: types: npx tsc --noEmit; lint: npm run lint. Run them before that."
    );

    checks.resolveImpl = () => ({
      workspaceId: "",
      source: "none",
      setupMinutes: 30,
      checks: [],
    });
    const none = await codeTask({ title: "No checks" });
    await startTask(none);
    expect(String(runs.starts()[1]!.request?.prompt)).not.toContain(
      "When you say you are done"
    );

    checks.resolveImpl = () => ({
      workspaceId: "",
      source: "file",
      setupMinutes: 30,
      checks: [],
      file: {
        hash: "abc",
        approved: false,
        checks: [{ name: "types", run: "npx tsc --noEmit", minutes: 10 }],
      },
    });
    const unapproved = await codeTask({ title: "Unapproved file" });
    await startTask(unapproved);
    expect(String(runs.starts()[2]!.request?.prompt)).not.toContain(
      "When you say you are done"
    );
  });

  it("retry after a passed verification continues the run of the agent", async () => {
    const task = await codeTask();
    await startTask(task);
    checks.resolveImpl = () => storedChecks([]);
    await finishRun("run-1");
    const waiting = await unit.tasks.get(task.id);
    expect(waiting.status).toBe("in_review");
    expect(waiting.waiting?.on).toBe("person");
    await flow.retry(task.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    expect(runs.continues()).toHaveLength(1);
  });
});
