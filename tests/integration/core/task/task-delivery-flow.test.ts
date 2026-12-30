import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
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
  snapshots: string[] = [];
  changesCalls: Array<{ path: string; since: string }> = [];
  gone = new Set<string>();
  mergeQueue: Array<Record<string, any>> = [];
  commitQueue: Array<Record<string, any>> = [];
  closeQueue: Array<Record<string, any>> = [];
  summaryError?: Error;
  changesError?: Error;
  changedFiles: string[] = ["a.txt"];
  openCounter = 0;

  private ensureThere(path: string): void {
    if (this.gone.has(path)) {
      throw new Error(`git could not start in ${path}`);
    }
  }

  async present(worktree: { path: string }): Promise<boolean> {
    return !this.gone.has(worktree.path);
  }

  async head(worktree: { branch: string; path: string }): Promise<string> {
    this.ensureThere(worktree.path);
    return `head-${worktree.branch}`;
  }

  async summary(_worktree: unknown, _since: string) {
    if (this.summaryError) throw this.summaryError;
    return {
      commits: 1,
      files: [{ path: "a.txt", added: 1, removed: 0 }],
    };
  }

  async available(_workspaceId: string) {
    return { ok: true, branch: "main" };
  }

  async open(request: { taskId: string; workspaceId: string; from?: string }) {
    this.opens.push({ ...request });
    this.openCounter += 1;
    const branch = `wt/task-${request.taskId.slice(0, 8)}-${this.openCounter}`;
    return {
      path: `/wt/${request.taskId}-${this.openCounter}`,
      branch,
      base: request.from ?? "main",
      baseCommit: `base-${this.openCounter}`,
      workspaceId: `wt-ws-${this.openCounter}`,
    };
  }

  async start(worktree: { branch: string; path: string }): Promise<string> {
    this.ensureThere(worktree.path);
    return `start-${worktree.branch}`;
  }

  async commitAll(worktree: { path: string }, _message: string) {
    this.ensureThere(worktree.path);
    return this.commitQueue.shift() ?? { committed: false };
  }

  async snapshot(path: string): Promise<string> {
    this.snapshots.push(path);
    return `tree-${this.snapshots.length}`;
  }

  async changes(path: string, since: string) {
    this.ensureThere(path);
    if (this.changesError) throw this.changesError;
    this.changesCalls.push({ path, since });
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
    return (
      this.mergeQueue.shift() ?? {
        ok: true,
        commit: `merge-commit-${this.merges.length}`,
      }
    );
  }

  async close(
    worktree: { path: string },
    workspaceId: string,
    options?: { keepBranch?: true }
  ) {
    this.closes.push({
      path: worktree.path,
      workspaceId,
      ...(options?.keepBranch ? { keepBranch: true } : {}),
    });
    return this.closeQueue.shift() ?? { removed: true };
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

describe("TaskFlowService with the folder and merge seam (fake delivery)", () => {
  let unit: ScopingUnit;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let sessions: FakeSessions;
  let delivery: FakeDelivery;
  let agentId: string;
  let workspaceId: string;
  let stop: () => void;
  let disposeDelivery: () => void;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-delivery-flow");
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
    workspaceId = await unit.newWorkspace("Flow workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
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
    });
    disposeDelivery = flow.useDelivery(delivery);
  });

  afterEach(async () => {
    disposeDelivery();
    stop();
    await unit.dispose();
  });

  async function drain(): Promise<void> {
    for (let round = 0; round < 60; round += 1) {
      const pending = [...(flow as any).taskQueues.values()] as Promise<void>[];
      const wakes = [...(flow as any).wakeQueues.values()] as Promise<void>[];
      const choosing = (flow as any).choosing as Promise<void>;
      if (!pending.length && !wakes.length) {
        await new Promise((resolve) => setTimeout(resolve, 2));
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
    for (let attempt = 0; attempt < 400; attempt += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("condition never held");
  }

  async function codeTask(extra: Record<string, any> = {}): Promise<TaskView> {
    const { worktrees, ...rest } = extra;
    const created = await unit.tasks.create({
      title: "Code task",
      status: "todo",
      kind: "code",
      workspaceId,
      agentProfileId: agentId,
      ...rest,
    });
    if (worktrees !== undefined) {
      return unit.tasks.settle(created.id, { worktrees }, ...[]);
    }
    return created;
  }

  async function subtask(
    parent: TaskView,
    extra: Record<string, any> = {}
  ): Promise<TaskView> {
    return unit.tasks.create({
      title: "Subtask",
      status: "todo",
      kind: "code",
      workspaceId,
      worktrees: true,
      parentId: parent.id,
      agentProfileId: agentId,
      ...extra,
    });
  }

  async function finishRun(runId: string, content = "Done.\nSTATUS: DONE") {
    runs.finish(runId, { status: "done", content });
    await drain();
  }

  it("a subtask starts from the branch of the task above, whose folder is made first", async () => {
    const main = await codeTask({ title: "Main" });
    const sub = await subtask(main, { title: "Sub" });
    await flow.start(sub.id, { by: "person" });
    await drain();
    expect(delivery.opens).toHaveLength(2);
    expect(delivery.opens[0]!.taskId).toBe(main.id);
    expect(delivery.opens[0]!.from).toBeUndefined();
    expect(delivery.opens[1]!.taskId).toBe(sub.id);
    const mainStored = await unit.tasks.get(main.id);
    const subStored = await unit.tasks.get(sub.id);
    expect(delivery.opens[1]!.from).toBe(mainStored.worktree?.branch);
    expect(mainStored.worktree?.base).toBe("main");
    expect(subStored.worktree?.base).toBe(mainStored.worktree?.branch);
    const started = runs.starts()[0]!;
    expect(started.request?.workspaceId).toBe(subStored.worktree?.workspaceId);
    expect(started.request?.scopeWorkspaceId).toBe(workspaceId);
  });

  it("merges into the task above, and only the main one into the base", async () => {
    const main = await codeTask({ title: "Main" });
    const sub = await subtask(main, { title: "Sub" });
    await flow.start(sub.id, { by: "person" });
    await drain();
    await finishRun("run-1");
    const subStored = await unit.tasks.get(sub.id);
    expect(subStored.status).toBe("in_review");
    await flow.approve(sub.id, { by: "person" });
    await drain();
    const mainStored = await unit.tasks.get(main.id);
    expect(delivery.merges).toHaveLength(1);
    expect(delivery.merges[0]!.path).toBe(mainStored.worktree?.path);
    expect(delivery.merges[0]!.into).toBe(mainStored.worktree?.branch);
    expect(delivery.merges[0]!.branch).toBe(subStored.worktree?.branch);
    expect(delivery.closes[0]!.path).toBe(subStored.worktree?.path);
    expect((await unit.tasks.get(sub.id)).status).toBe("done");
    // The main task merges into the base branch of the workspace.
    await flow.start(main.id, { by: "person" });
    await drain();
    await finishRun("run-2");
    await flow.approve(main.id, { by: "person" });
    await drain();
    expect(delivery.merges).toHaveLength(2);
    expect(delivery.merges[1]!.into).toBe("main");
    expect(delivery.merges[1]!.path).not.toBe(mainStored.worktree?.path);
    expect((await unit.tasks.get(main.id)).status).toBe("done");
  });

  it("the folder and the branch follow the choice of the task, then of the main task, then of the setting", async () => {
    const cases: Array<{
      setting: "remove" | "keep-branch" | "keep";
      main?: "remove" | "keep-branch" | "keep";
      sub?: "remove" | "keep-branch" | "keep";
      close?: { keepBranch?: true };
      kept?: "folder" | "branch";
    }> = [
      {
        setting: "remove",
        main: "keep",
        sub: "keep-branch",
        close: { keepBranch: true },
        kept: "branch",
      },
      { setting: "remove", main: "keep", kept: "folder" },
      { setting: "keep-branch", close: { keepBranch: true }, kept: "branch" },
      { setting: "keep", main: "remove", close: {} },
    ];
    for (const entry of cases) {
      flow.configure({ ...flow.settings(), afterMerge: entry.setting });
      const main = await codeTask({
        title: `Main ${entry.setting} ${entry.main ?? "none"}`,
      });
      if (entry.main) {
        await unit.tasks.settle(main.id, { afterMerge: entry.main });
      }
      const sub = await subtask(main, {
        title: `Sub ${entry.setting} ${entry.sub ?? "none"}`,
      });
      if (entry.sub) {
        await unit.tasks.settle(sub.id, { afterMerge: entry.sub });
      }
      await flow.start(sub.id, { by: "person" });
      await drain();
      const started = runs.starts()[runs.starts().length - 1]!;
      await finishRun(started.runId!);
      delivery.closes.length = 0;
      await flow.approve(sub.id, { by: "person" });
      await drain();
      const stored = await unit.tasks.get(sub.id);
      expect(stored.status).toBe("done");
      const closed = delivery.closes.find(
        (row) => row.path === stored.worktree?.path
      );
      if (entry.close === undefined) {
        expect(closed).toBeUndefined();
        expect(stored.folderKept).toBe("folder");
        const thread = await unit.tasks.wholeThread(sub.id);
        expect(
          thread.some(
            (row) =>
              row.kind === "status" &&
              row.text.includes(stored.worktree?.path ?? "?")
          )
        ).toBe(true);
      } else {
        expect(closed).toBeTruthy();
        expect(closed?.keepBranch).toBe(entry.close.keepBranch);
        expect(stored.folderKept).toBe(entry.kept);
      }
    }
  });

  it("keep-branch records the kept branch also when the close refuses to remove the folder", async () => {
    flow.configure({ ...flow.settings(), afterMerge: "keep-branch" });
    const task = await codeTask({ title: "Refused close" });
    await flow.start(task.id, { by: "person" });
    await drain();
    await finishRun(runs.starts()[runs.starts().length - 1]!.runId!);
    delivery.closes.length = 0;
    delivery.closeQueue.push({
      removed: false,
      warning: "it holds work that is not committed",
    });
    await flow.approve(task.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(stored.folderKept).toBe("branch");
    expect(
      delivery.closes.find((row) => row.path === stored.worktree?.path)
        ?.keepBranch
    ).toBe(true);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) =>
          row.kind === "warning" &&
          row.text.includes("it holds work that is not committed")
      )
    ).toBe(true);
  });

  it("a kept folder is removed when the person asks, and stays when it would lose something", async () => {
    flow.configure({ ...flow.settings(), afterMerge: "keep" });
    const first = await codeTask({ title: "Kept" });
    await flow.start(first.id, { by: "person" });
    await drain();
    await finishRun(runs.starts()[runs.starts().length - 1]!.runId!);
    await flow.approve(first.id, { by: "person" });
    await drain();
    const kept = await unit.tasks.get(first.id);
    expect(kept.folderKept).toBe("folder");
    delivery.closes.length = 0;
    const removed = await flow.removeFolder(first.id, { by: "person" });
    expect(removed.folderKept).toBeUndefined();
    const closed = delivery.closes.find(
      (row) => row.path === kept.worktree?.path
    );
    expect(closed).toBeTruthy();
    expect(closed?.keepBranch).toBeUndefined();

    const second = await codeTask({ title: "Kept with work" });
    await flow.start(second.id, { by: "person" });
    await drain();
    await finishRun(runs.starts()[runs.starts().length - 1]!.runId!);
    await flow.approve(second.id, { by: "person" });
    await drain();
    expect((await unit.tasks.get(second.id)).folderKept).toBe("folder");
    delivery.closeQueue.push({
      removed: false,
      warning: "it holds work that is not committed",
    });
    const refused = await rejection(
      flow.removeFolder(second.id, { by: "person" })
    );
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect((refused as Error).message).toContain(
      "it holds work that is not committed"
    );
    expect((await unit.tasks.get(second.id)).folderKept).toBe("folder");

    const gone = await rejection(flow.removeFolder(first.id, { by: "person" }));
    expect(gone).toBeInstanceOf(TaskTransitionError);
    expect((gone as Error).message).toContain("There is no folder to remove");
  });

  it("after a restart the choice still holds", async () => {
    flow.configure({ ...flow.settings(), afterMerge: "keep" });
    const task = await codeTask({ title: "Restarted" });
    await unit.tasks.settle(task.id, { afterMerge: "keep-branch" });
    await flow.start(task.id, { by: "person" });
    await drain();
    await finishRun(runs.starts()[runs.starts().length - 1]!.runId!);
    disposeDelivery();
    stop();
    const profiles = Service.get<AgentProfileService>(
      "harness-agent-profiles"
    );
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
    });
    disposeDelivery = flow.useDelivery(delivery);
    delivery.closes.length = 0;
    await flow.approve(task.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("done");
    expect(stored.afterMerge).toBe("keep-branch");
    expect(stored.folderKept).toBe("branch");
    expect(
      delivery.closes.find((row) => row.path === stored.worktree?.path)
        ?.keepBranch
    ).toBe(true);
  });

  it("a conflict goes back to the agent", async () => {
    const main = await codeTask({ title: "Main" });
    const sub = await subtask(main, { title: "Sub" });
    await flow.start(sub.id, { by: "person" });
    await drain();
    await finishRun("run-1");
    delivery.mergeQueue.push(
      { ok: false, reason: "conflict", files: ["a.txt"], detail: "" },
      { ok: false, reason: "conflict", files: ["a.txt"], detail: "" }
    );
    await flow.approve(sub.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(sub.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.finished).toBeUndefined();
    expect(delivery.merges[1]).toMatchObject({
      path: stored.worktree?.path,
      into: stored.worktree?.branch,
      branch: stored.worktree?.base,
      leaveConflict: true,
    });
    const continued = runs.continues();
    expect(continued).toHaveLength(1);
    expect(String(continued[0]!.input?.prompt)).toContain(
      `The branch ${stored.worktree?.base} was brought into your folder and has conflicts in: a.txt.`
    );
  });

  it("a conflict of the main task becomes a subtask that receives the base branch, and the folder of the main task has no merge open", async () => {
    const main = await codeTask({ title: "Main" });
    await flow.start(main.id, { by: "person" });
    await drain();
    await finishRun("run-1");
    delivery.mergeQueue.push({
      ok: false,
      reason: "conflict",
      files: ["x.txt"],
      detail: "",
    });
    await flow.approve(main.id, { by: "person" });
    await drain();
    expect(delivery.merges).toHaveLength(1);
    expect(delivery.merges[0]!.leaveConflict).toBeUndefined();
    const told = runs.continues();
    expect(told).toHaveLength(1);
    expect(String(told[0]!.input?.prompt)).toContain(
      "The merge into main has conflicts in: x.txt. Bring main into the work and solve them keeping both intentions."
    );
    const thread = await unit.tasks.wholeThread(main.id);
    const bringIn = thread.find(
      (row) => row.kind === "merge" && row.facts?.bringIn === "main"
    );
    expect(bringIn).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 3));
    const sub = await subtask(main, { title: "Fix the base" });
    await flow.start(sub.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(sub.id);
    const broughtIn = delivery.merges.find(
      (call) => call.path === stored.worktree?.path
    );
    expect(broughtIn).toMatchObject({
      into: stored.worktree?.branch,
      branch: "main",
      leaveConflict: true,
    });
  });

  it("dirty keeps the task in review and says why", async () => {
    const main = await codeTask({ title: "Main" });
    await flow.start(main.id, { by: "person" });
    await drain();
    await finishRun("run-1");
    delivery.mergeQueue.push({
      ok: false,
      reason: "dirty",
      files: ["a.txt"],
      detail: "",
    });
    const error = await rejection(flow.approve(main.id, { by: "person" }));
    await drain();
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as Error).message).toContain(
      "You have changes in files that this task also changed: a.txt. Commit or put them away, and approve again."
    );
    expect((error as TaskTransitionError).code).toBe(409);
    const stored = await unit.tasks.get(main.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "You have changes in files that this task also changed: a.txt. Commit or put them away, and approve again.",
    });
    expect(stored.finished).toBeUndefined();
  });

  it("without folders, code tasks run one at a time", async () => {
    const first = await codeTask({ title: "First", worktrees: false });
    const second = await codeTask({ title: "Second", worktrees: false });
    await flow.start(first.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    await flow.start(second.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    const waiting = await unit.tasks.get(second.id);
    expect(waiting.waiting).toEqual({
      on: "folder",
      who: first.id,
      why: "First is using the folder",
    });
    expect(waiting.holder).toBeUndefined();
    expect(waiting.status).toBe("todo");
    await finishRun("run-1");
    // The task in review keeps the folder: the next code task waits until it is approved.
    expect((await unit.tasks.get(first.id)).status).toBe("in_review");
    expect(runs.starts()).toHaveLength(1);
    await flow.approve(first.id, { by: "person" });
    await drain();
    await waitUntil(() => runs.starts().length === 2);
    await drain();
    const started = await unit.tasks.get(second.id);
    expect(started.status).toBe("in_progress");
    expect(started.waiting).toBeUndefined();
    expect(runs.starts()[1]!.request?.workspaceId).toBe(workspaceId);
    expect(started.worktree?.path).toBeTruthy();
    expect(started.worktree?.workspaceId).toBe(workspaceId);
  });

  it("with no folder, approving merges nothing, and the next code task waits until then", async () => {
    const first = await codeTask({ title: "First", worktrees: false });
    const second = await codeTask({ title: "Second", worktrees: false });
    await flow.start(first.id, { by: "person" });
    await drain();
    await finishRun("run-1");
    expect((await unit.tasks.get(first.id)).status).toBe("in_review");
    await flow.start(second.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    const waiting = await unit.tasks.get(second.id);
    expect(waiting.waiting).toEqual({
      on: "folder",
      who: first.id,
      why: "First is using the folder",
    });
    let commits = 0;
    const originalCommitAll = delivery.commitAll.bind(delivery);
    delivery.commitAll = async (worktree: any, message: any) => {
      commits += 1;
      return originalCommitAll(worktree, message);
    };
    await flow.approve(first.id, { by: "person" });
    await drain();
    expect(delivery.merges).toHaveLength(0);
    expect(delivery.closes).toHaveLength(0);
    expect(commits).toBe(0);
    expect((await unit.tasks.get(first.id)).status).toBe("done");
    await waitUntil(() => runs.starts().length === 2);
    await drain();
    expect((await unit.tasks.get(second.id)).status).toBe("in_progress");
  });

  it("a wake and a finding wait for the folder that another task uses", async () => {
    // A finding for an agent task waits for the folder and is delivered when it ends.
    const finding = await codeTask({ title: "Finding", worktrees: false });
    await flow.start(finding.id, { by: "person" });
    await drain();
    await finishRun("run-1", "Blocked.\nSTATUS: BLOCKED - Need the rest");
    const holder = await codeTask({ title: "Holder", worktrees: false });
    await flow.start(holder.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(2);
    const told = await flow.message(finding.id, {
      author: "person",
      text: "Please fix the border",
    });
    expect(told.delivered).toBe("when its turn ends");
    expect(runs.continues()).toHaveLength(0);
    const waitingFinding = await unit.tasks.get(finding.id);
    expect(waitingFinding.waiting).toEqual({
      on: "folder",
      who: holder.id,
      why: "Holder is using the folder",
    });
    await finishRun("run-2");
    // In review the holder still keeps the folder until the person approves it.
    await flow.approve(holder.id, { by: "person" });
    await drain();
    await waitUntil(() => runs.continues().length === 1);
    await drain();
    expect(String(runs.continues()[0]!.input?.prompt)).toContain(
      "Please fix the border"
    );
    await finishRun("run-1");
    await flow.approve(finding.id, { by: "person" });
    await drain();

    // A wake waits for the folder too, and the end of the holder delivers it.
    const asked = await codeTask({ title: "Asker", worktrees: false });
    await flow.start(asked.id, { by: "person" });
    await drain();
    const askedStored = await unit.tasks.get(asked.id);
    await finishRun("run-3", "Blocked.\nSTATUS: BLOCKED - Need the rest");
    const subOfAsked = await unit.tasks.create({
      title: "Sub of asker",
      status: "todo",
      kind: "work",
      workspaceId,
      parentId: asked.id,
      agentProfileId: agentId,
    });
    await unit.tasks.settle(subOfAsked.id, {
      requesterSessionId: askedStored.sessionId,
      status: "blocked",
      waiting: { on: "agent", who: agentId, why: "Need" },
      notice: "due",
    });
    const blocker = await codeTask({ title: "Blocker", worktrees: false });
    await flow.start(blocker.id, { by: "person" });
    await drain();
    const before = runs.continues().length;
    await flow.wake(askedStored.sessionId!);
    await drain();
    expect(runs.continues().length).toBe(before);
    const waitingWake = await unit.tasks.get(asked.id);
    expect(waitingWake.waiting).toEqual({
      on: "folder",
      who: blocker.id,
      why: "Blocker is using the folder",
    });
    expect((await unit.tasks.get(subOfAsked.id)).notice).toBe("due");
    await finishRun(runs.starts().at(-1)!.runId!);
    expect(runs.continues().length).toBe(before);
    await flow.approve(blocker.id, { by: "person" });
    await drain();
    await waitUntil(() => runs.continues().length === before + 1);
    await drain();
    expect(String(runs.continues().at(-1)!.input?.prompt)).toContain(
      "Sub of asker"
    );
  });

  it("a task that is not code never asks for a folder", async () => {
    const work = await unit.tasks.create({
      title: "Write the doc",
      status: "todo",
      workspaceId,
      agentProfileId: agentId,
    });
    await flow.start(work.id, { by: "person" });
    await drain();
    expect(delivery.opens).toHaveLength(0);
    expect(delivery.merges).toHaveLength(0);
    expect(runs.starts()).toHaveLength(1);
    expect(runs.starts()[0]!.request?.workspaceId).toBe(workspaceId);
    await finishRun("run-1");
    await flow.approve(work.id, { by: "person" });
    await drain();
    expect(delivery.merges).toHaveLength(0);
    expect((await unit.tasks.get(work.id)).status).toBe("done");
  });

  it("with no git it runs in the folder of the workspace", async () => {
    disposeDelivery();
    const first = await codeTask({ title: "First" });
    const second = await codeTask({ title: "Second" });
    await flow.start(first.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    expect(runs.starts()[0]!.request?.workspaceId).toBe(workspaceId);
    await flow.start(second.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    expect((await unit.tasks.get(second.id)).waiting?.on).toBe("folder");
    await finishRun("run-1");
    await waitUntil(() => runs.starts().length === 2);
    await drain();
    expect((await unit.tasks.get(first.id)).worktree).toBeUndefined();
    expect((await unit.tasks.get(second.id)).status).toBe("in_progress");
  });

  it("with git turned off, a task with its own folder waits for the person", async () => {
    const task = await codeTask({ title: "Own" });
    await unit.tasks.settle(task.id, {
      worktree: {
        path: "/wt/own",
        branch: "wt/task-own",
        base: "main",
        baseCommit: "c0",
        workspaceId: "wt-ws-own",
      },
      branch: "wt/task-own",
    });
    disposeDelivery();
    await flow.start(task.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(0);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting).toEqual({
      on: "folder",
      who: "person",
      why: "Git is off, and this task has a folder of its own",
    });
  });

  it("a card of a person that waited for the folder starts when it is free", async () => {
    const first = await codeTask({ title: "First", worktrees: false });
    const second = await codeTask({ title: "Second", worktrees: false });
    await flow.start(first.id, { by: "person" });
    await drain();
    await flow.start(second.id, { by: "person" });
    await drain();
    expect(runs.starts()).toHaveLength(1);
    await finishRun("run-1");
    // In review the first still holds the folder; approving it frees the folder.
    await flow.approve(first.id, { by: "person" });
    await drain();
    await waitUntil(() => runs.starts().length === 2);
    await drain();
    expect((await unit.tasks.get(second.id)).status).toBe("in_progress");
    expect(runs.starts()[1]!.taskId).toBe(second.id);
  });

  it("a merge waits for the agent of the task above", async () => {
    const main = await codeTask({ title: "Main" });
    const sub = await subtask(main, { title: "Sub" });
    await flow.start(main.id, { by: "person" });
    await drain();
    await flow.start(sub.id, { by: "person" });
    await drain();
    const subRun = runs.starts().find((call) => call.taskId === sub.id)!;
    runs.finish(subRun.runId!, { status: "done", content: "Done.\nSTATUS: DONE" });
    await drain();
    await flow.approve(sub.id, { by: "person" });
    await drain();
    expect(delivery.merges).toHaveLength(0);
    const waiting = await unit.tasks.get(sub.id);
    expect(waiting.status).toBe("in_review");
    expect(waiting.waiting).toEqual({
      on: "folder",
      who: main.id,
      why: "Main is using the folder",
    });
    const mainRun = runs.starts().find((call) => call.taskId === main.id)!;
    await finishRun(mainRun.runId!);
    await waitUntil(() => delivery.merges.length === 1);
    await drain();
    expect((await unit.tasks.get(sub.id)).status).toBe("done");
  });

  it("a run in the folder of a task keeps the scope of the workspace of the person, also when it goes on", async () => {
    const task = await codeTask({ title: "Scoped" });
    await flow.start(task.id, { by: "person" });
    await drain();
    const started = runs.starts()[0]!;
    const stored = await unit.tasks.get(task.id);
    expect(started.request?.workspaceId).toBe(stored.worktree?.workspaceId);
    expect(started.request?.workspaceId).not.toBe(workspaceId);
    expect(started.request?.scopeWorkspaceId).toBe(workspaceId);
    await finishRun("run-1");
    await flow.message(task.id, { author: "person", text: "Go on" });
    await drain();
    const continued = runs.continues();
    expect(continued).toHaveLength(1);
    expect(continued[0]!.runId).toBe(started.runId);
    // The run keeps the start fields it was given.
    expect(started.request?.scopeWorkspaceId).toBe(workspaceId);
  });

  it("what changed is stored before the merge", async () => {
    const task = await codeTask({ title: "Summarized" });
    await flow.start(task.id, { by: "person" });
    await drain();
    const opened = (await unit.tasks.get(task.id)).worktree!;
    await finishRun("run-1");
    let seenBeforeMerge: Record<string, any> | undefined;
    const originalMerge = delivery.merge.bind(delivery);
    delivery.merge = async (request: Record<string, any>) => {
      seenBeforeMerge = (await unit.tasks.get(task.id)).finished;
      return originalMerge(request);
    };
    await flow.approve(task.id, { by: "person" });
    await drain();
    expect(seenBeforeMerge).toBeTruthy();
    expect(seenBeforeMerge?.into).toBe("main");
    expect(seenBeforeMerge?.base).toBe(`start-${opened.branch}`);
    expect(seenBeforeMerge?.commits).toBe(1);
    expect(seenBeforeMerge?.files).toEqual([
      { path: "a.txt", added: 1, removed: 0 },
    ]);
    expect(seenBeforeMerge?.report).toContain("Done.");
    const done = await unit.tasks.get(task.id);
    expect(done.status).toBe("done");
    expect(done.finished?.commit).toBe("merge-commit-1");

    // A summary that throws keeps the merge and leaves a warning.
    const second = await codeTask({ title: "No summary" });
    await flow.start(second.id, { by: "person" });
    await drain();
    await finishRun("run-2");
    delivery.summaryError = new Error("summary broke");
    await flow.approve(second.id, { by: "person" });
    await drain();
    const doneSecond = await unit.tasks.get(second.id);
    expect(doneSecond.status).toBe("done");
    expect(doneSecond.finished).toBeUndefined();
    const warnings = (await unit.tasks.wholeThread(second.id)).filter(
      (row) =>
        row.kind === "warning" &&
        row.text.startsWith("The summary of what changed was not made:")
    );
    expect(warnings).toHaveLength(1);
    delivery.summaryError = undefined;

    // A conflict clears the summary.
    const third = await codeTask({ title: "Conflict summary" });
    await flow.start(third.id, { by: "person" });
    await drain();
    await finishRun("run-3");
    delivery.mergeQueue.push({
      ok: false,
      reason: "conflict",
      files: ["x.txt"],
      detail: "",
    });
    await flow.approve(third.id, { by: "person" });
    await drain();
    expect((await unit.tasks.get(third.id)).finished).toBeUndefined();
  });

  it("a folder that is gone is said, and tried again in another", async () => {
    const task = await codeTask({ title: "Gone" });
    await flow.start(task.id, { by: "person" });
    await drain();
    await finishRun("run-1");
    const first = await unit.tasks.get(task.id);
    const oldPath = first.worktree!.path;
    const oldBranch = first.worktree!.branch;
    delivery.gone.add(oldPath);
    await flow.start(task.id, { by: "person" });
    await drain();
    const blocked = await unit.tasks.get(task.id);
    expect(blocked.status).toBe("blocked");
    expect(blocked.holder).toBeUndefined();
    expect(blocked.waiting).toEqual({
      on: "folder",
      who: "person",
      why: `The folder of this task is gone: ${oldPath}`,
    });
    expect(runs.starts()).toHaveLength(1);
    await flow.retry(task.id, { by: "person" });
    await drain();
    const retried = await unit.tasks.get(task.id);
    expect(retried.status).toBe("in_progress");
    expect(retried.worktree?.path).not.toBe(oldPath);
    expect(retried.sessionId).not.toBe(first.sessionId);
    expect(runs.starts()).toHaveLength(2);
    expect(String(runs.starts()[1]!.request?.prompt)).toContain(
      "What was done before, in a folder that is gone:"
    );
    expect(String(runs.starts()[1]!.request?.prompt)).toContain("Done.");
    const warning = (await unit.tasks.wholeThread(task.id)).find(
      (row) =>
        row.kind === "warning" &&
        row.text === `The work done before is on the branch ${oldBranch}.`
    );
    expect(warning).toBeTruthy();

    // The folder removed during the run says so at the end of the run.
    const mid = await codeTask({ title: "Mid-run gone" });
    await flow.start(mid.id, { by: "person" });
    await drain();
    const midStored = await unit.tasks.get(mid.id);
    const midPath = midStored.worktree!.path;
    const midRun = runs.starts().at(-1)!.runId!;
    delivery.gone.add(midPath);
    await finishRun(midRun);
    const midBlocked = await unit.tasks.get(mid.id);
    expect(midBlocked.status).toBe("blocked");
    expect(midBlocked.holder).toBeUndefined();
    expect(midBlocked.waiting).toEqual({
      on: "folder",
      who: "person",
      why: `The folder of this task is gone: ${midPath}`,
    });

    // An unexpected git failure at the end of the run settles the task blocked with the reason.
    const failing = await codeTask({ title: "Unreadable" });
    await flow.start(failing.id, { by: "person" });
    await drain();
    const failingRun = runs.starts().at(-1)!.runId!;
    delivery.changesError = new Error("git diff broke");
    await finishRun(failingRun);
    const failedStored = await unit.tasks.get(failing.id);
    expect(failedStored.status).toBe("blocked");
    expect(failedStored.holder).toBeUndefined();
    expect(failedStored.waiting).toEqual({
      on: "folder",
      who: "person",
      why: "The folder could not be read: git diff broke",
    });
    delivery.changesError = undefined;
  });

  it("work brought from another branch leaves a line in the thread", async () => {
    const task = await codeTask({ title: "Moved" });
    await flow.start(task.id, { by: "person" });
    await drain();
    const stored = await unit.tasks.get(task.id);
    delivery.commitQueue.push({ committed: true, movedFrom: "side" });
    await finishRun("run-1");
    const warning = (await unit.tasks.wholeThread(task.id)).find(
      (row) =>
        row.kind === "warning" &&
        row.text ===
          `The work was on the branch side and was brought to ${stored.worktree!.branch}.`
    );
    expect(warning).toBeTruthy();
  });

  it("a refusal bringing the base into a subtask folder names that folder, and a detached folder says so", async () => {
    const main = await codeTask({ title: "Main" });
    const sub = await subtask(main, { title: "Sub" });
    await flow.start(sub.id, { by: "person" });
    await drain();
    const subRun = runs.starts().find((call) => call.taskId === sub.id)!;
    await finishRun(subRun.runId!);
    const stored = await unit.tasks.get(sub.id);
    delivery.mergeQueue.push(
      { ok: false, reason: "conflict", files: ["x.txt"], detail: "" },
      { ok: false, reason: "wrong-branch", files: [], detail: "no branch" }
    );
    const error = await rejection(flow.approve(sub.id, { by: "person" }));
    await drain();
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as Error).message).toContain(
      `Your copy of the project is on no branch, and the task goes to ${stored.worktree?.branch}. Change to it and approve again.`
    );
    expect((await unit.tasks.get(sub.id)).status).toBe("in_review");

    const main2 = await codeTask({ title: "Main 2" });
    const sub2 = await subtask(main2, { title: "Sub 2" });
    await flow.start(sub2.id, { by: "person" });
    await drain();
    const subRun2 = runs.starts().find((call) => call.taskId === sub2.id)!;
    await finishRun(subRun2.runId!);
    const stored2 = await unit.tasks.get(sub2.id);
    delivery.mergeQueue.push(
      { ok: false, reason: "conflict", files: ["x.txt"], detail: "" },
      { ok: false, reason: "busy", files: [], detail: "A git operation is in progress" }
    );
    const busy = await rejection(flow.approve(sub2.id, { by: "person" }));
    await drain();
    expect(busy).toBeInstanceOf(TaskTransitionError);
    expect((busy as Error).message).toContain(
      `A git operation is open in ${stored2.worktree?.path}. Finish it and approve again.`
    );
    expect((await unit.tasks.get(sub2.id)).status).toBe("in_review");
  });
});
