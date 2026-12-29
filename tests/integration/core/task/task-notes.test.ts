import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LLM_KEY = Symbol.for("harness-llm");

function clearLlmStub(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  delete cache[LLM_KEY];
}

class FakeSessions {
  sessions = new Map<string, Record<string, any>>();
  events = new Map<
    string,
    Array<{ type: string; payload: Record<string, any>; ts: number }>
  >();
  closing = false;
  turnRunning = new Set<string>();
  cancelledTurns: string[] = [];
  historyReads = new Map<string, number>();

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
    this.historyReads.set(id, (this.historyReads.get(id) ?? 0) + 1);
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
  calls: Array<{ kind: string; runId?: string; input?: Record<string, any> }> =
    [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>) {
    const runId = `agentic-${++this.counter}`;
    this.calls.push({ kind: "start", runId });
    await this.sessions.createSession({
      sessionId: runId,
      title: runId,
      model: "mock-model",
      ...(request.taskId ? { taskId: request.taskId } : {}),
    });
    await this.sessions.append(runId, "agentic/run-start", {
      taskId: request.taskId,
    });
    const view = {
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
    } as AgenticRunView;
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>) {
    this.calls.push({ kind: "continue", runId, input });
    const current = this.views.get(runId);
    if (!current) throw new Error(`unknown run ${runId}`);
    return current;
  }

  async cancel(runId: string) {
    this.calls.push({ kind: "cancel", runId });
    return { runId, cancelled: true };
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

  continues() {
    return this.calls.filter((call) => call.kind === "continue");
  }

  cancels() {
    return this.calls.filter((call) => call.kind === "cancel");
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
    options.onInputCommitted?.();
    return {};
  }

  partialText(sessionId: string) {
    const pieces = this.partial.get(sessionId);
    return pieces === undefined
      ? undefined
      : { stepId: "s", startSeq: 0, pieces, blocks: [] };
  }
}

class FakeBus {
  handlers = new Map<string, Array<(payload: any) => unknown>>();
  register(event: string, _mode: string, handler: (payload: any) => unknown) {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
    return () => {
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }
  emit(event: string, payload: any) {
    for (const handler of [...(this.handlers.get(event) ?? [])]) handler(payload);
  }
}

describe("TaskFlowService notes, checks and model in memory (fake clock)", () => {
  let unit: ScopingUnit;
  let profiles: AgentProfileService;
  let sessions: FakeSessions;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let bus: FakeBus;
  let flow: TaskFlowService;
  let stop: () => void;
  let workspaceId: string;
  let workerId: string;
  let rules: Record<string, any>;

  beforeEach(async () => {
    vi.useFakeTimers();
    clearLlmStub();
    unit = await bootScopingUnit("harness-task-notes");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    workerId = (
      await profiles.create({
        name: "Worker",
        persona: "Works.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    workspaceId = await unit.newWorkspace("Notes workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    bus = new FakeBus();
    rules = {
      teamId: "team-1",
      leadAgentId: workerId,
      reviewerOf: () => undefined,
      onFailureOf: () => "requester",
      approveSubtasks: "reviewer",
      approveMain: "person",
      reviewRounds: 2,
      reviewCriteria: "",
      tasksAtOnce: 12,
      delivery: "merge",
      rules: "",
      under: () => [],
      above: () => undefined,
      members: () => [workerId],
      instructionsOf: () => undefined,
      positionOf: () => "worker",
      phasesOf: () => [],
    };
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
      sessions: sessions as any,
      agents: agents as any,
      bus: bus as any,
      hierarchies: {
        rulesOf: async () => rules,
        defaults: () => ({ tasksAtOnce: 12 }),
      } as any,
    });
    flow.configure({ stallMinutes: 0, checkMinutes: 0 } as any);
  });

  afterEach(async () => {
    stop?.();
    clearLlmStub();
    vi.useRealTimers();
    await unit.dispose();
  });

  async function flush(): Promise<void> {
    for (let round = 0; round < 20; round += 1) {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
    }
  }

  async function createRunning(
    title: string,
    extra: Record<string, any> = {}
  ): Promise<{ task: TaskView; runId: string; sessionId: string }> {
    const created = await unit.tasks.create({
      title,
      status: "todo",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    });
    await unit.tasks.settle(created.id, { teamId: "team-1", ...extra });
    await flow.start(created.id, { by: "person" });
    await flush();
    const task = await unit.tasks.get(created.id);
    return { task, runId: task.runId!, sessionId: task.sessionId! };
  }

  function notesOf(taskId: string) {
    return unit.tasks.wholeThread(taskId).then((rows) =>
      rows.filter((row) => row.kind === "note")
    );
  }

  it("a note is kept and wakes nobody", async () => {
    const { task, sessionId } = await createRunning("Note task");
    const before = await unit.tasks.get(task.id);
    const result = await flow.note(sessionId, {
      did: "Ran the tests",
      next: "Fix the failure",
      changed: "Using the faster runner",
    });
    expect(result).toEqual({ noted: true });
    const rows = await notesOf(task.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].author).toBe(workerId);
    expect(rows[0].text).toBe(
      "Ran the tests\nNext: Fix the failure\nChanged: Using the faster runner"
    );
    const after = await unit.tasks.get(task.id);
    expect(after.revision).toBe(before.revision);
    expect(after.notice).toBe(before.notice);
    expect(runs.continues()).toHaveLength(0);
    expect(agents.turns).toHaveLength(0);

    const soon = await flow.note(sessionId, { did: "Too soon" });
    expect(soon.noted).toBe(false);
    expect(soon.why).toBe(
      "the last note is 1 seconds old: one each 2 minutes"
    );
    const tooLong = await flow.note(sessionId, {
      did: "x".repeat(400),
      next: "y".repeat(101),
    });
    expect(tooLong).toEqual({
      noted: false,
      why: "too long: 500 characters at most",
    });
    await vi.advanceTimersByTimeAsync(120_000);
    const again = await flow.note(sessionId, { did: "Second note" });
    expect(again).toEqual({ noted: true });
    expect(await notesOf(task.id)).toHaveLength(2);
  });

  it("two notes at once keep only one", async () => {
    const { task, sessionId } = await createRunning("Race note task");
    const results = await Promise.all([
      flow.note(sessionId, { did: "first at once" }),
      flow.note(sessionId, { did: "second at once" }),
    ]);
    expect(results.filter((result) => result.noted)).toHaveLength(1);
    const refused = results.find((result) => !result.noted)!;
    expect(refused.why).toContain("one each 2 minutes");
    expect(await notesOf(task.id)).toHaveLength(1);
  });

  it("a new run does not move the check of all", async () => {
    flow.configure({ stallMinutes: 1000, checkMinutes: 5 } as any);
    await createRunning("Check first");
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    await flush();
    await createRunning("Check second");
    await flush();
    const announce = vi.spyOn(unit.tasks, "announce");
    const list = vi.spyOn(unit.tasks, "list");
    await vi.advanceTimersByTimeAsync(60_000);
    await flush();
    expect(announce).toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
    announce.mockRestore();
    list.mockRestore();
  });

  it("a conversation outside a task reads its session once for a header", async () => {
    await sessions.createSession({
      sessionId: "plain-1",
      title: "Plain",
      model: "plain-model",
    });
    const getSession = vi.spyOn(sessions, "getSession");
    const header = {
      sessionId: "plain-1",
      type: "request/header",
      payload: { header: { provider: "provider-a", model: "plain-model" } },
    };
    bus.emit("session/event", header);
    await flush();
    bus.emit("session/event", header);
    await flush();
    expect(
      getSession.mock.calls.filter((call) => call[0] === "plain-1")
    ).toHaveLength(1);
    getSession.mockRestore();
  });

  it("a line NOTE is a note where there is no tool", async () => {
    Injectables.register(
      {
        providerDescriptor: (id: string) =>
          id === "claude-cli" ? { ownTools: true } : undefined,
      },
      LLM_KEY,
      { singleton: true },
      true
    );
    const { task, runId } = await createRunning("Line note task");
    bus.emit("session/event", {
      sessionId: runId,
      type: "request/header",
      payload: { header: { provider: "claude-cli", model: "cli-model" } },
    });
    await flush();
    const stream = (text: string) =>
      bus.emit("llm/stream", {
        sessionId: runId,
        chunk: { type: "text-delta", text },
      });
    stream("Checking the files.\nNO");
    stream("TE: Ran the suite\n");
    expect(await notesOf(task.id)).toHaveLength(0);
    flow.noteActivity(runId, { id: "t-1", name: "Bash" });
    await flush();
    let rows = await notesOf(task.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe("Ran the suite");

    await vi.advanceTimersByTimeAsync(120_000);
    stream("NOTE: first line\nNOTE: second line\n");
    bus.emit("llm/stream", {
      sessionId: runId,
      chunk: { type: "reasoning-delta", text: "thinking" },
    });
    await flush();
    rows = await notesOf(task.id);
    expect(rows).toHaveLength(2);
    expect(rows[1].text).toBe("second line");

    await vi.advanceTimersByTimeAsync(120_000);
    stream("NOTE: only text after it\nAll done.\nSTATUS: DONE");
    await flush();
    expect(await notesOf(task.id)).toHaveLength(2);
  });

  it("a check of twelve tasks reads nothing from the store", async () => {
    flow.configure({ stallMinutes: 1000, checkMinutes: 5 } as any);
    const running: Array<{ task: TaskView; sessionId: string }> = [];
    for (let index = 0; index < 12; index += 1) {
      running.push(await createRunning(`Task ${index + 1}`));
    }
    await flush();
    const announce = vi.spyOn(unit.tasks, "announce");
    const list = vi.spyOn(unit.tasks, "list");
    const get = vi.spyOn(unit.tasks, "get");
    const wholeThread = vi.spyOn(unit.tasks, "wholeThread");
    announce.mockClear();
    list.mockClear();
    get.mockClear();
    wholeThread.mockClear();
    const historyReads = new Map(sessions.historyReads);

    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(announce).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(announce).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(announce).toHaveBeenCalledTimes(3);
    expect(list).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(wholeThread).not.toHaveBeenCalled();
    expect(sessions.historyReads).toEqual(historyReads);

    flow.configure({ stallMinutes: 1000, checkMinutes: 1 } as any);
    await vi.advanceTimersByTimeAsync(60_000);
    await flush();
    expect(announce).toHaveBeenCalledTimes(4);
    expect(list).not.toHaveBeenCalled();
    expect(wholeThread).not.toHaveBeenCalled();
    expect(running.every((entry) => entry.task.id)).toBe(true);
    announce.mockRestore();
    list.mockRestore();
    get.mockRestore();
    wholeThread.mockRestore();
  });

  it("silent is said and stops nothing, a command is said as running", async () => {
    flow.configure({ stallMinutes: 1000, checkMinutes: 5 } as any);
    const { task, runId } = await createRunning("Silent task");
    const announce = vi.spyOn(unit.tasks, "announce");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(announce).toHaveBeenCalled();
    let memory = flow.activityOf(task.id);
    expect(memory.activity?.state).toBe("silent");
    expect(memory.activity?.since).toBe(memory.lastActivityAt);
    expect(runs.cancels()).toHaveLength(0);
    expect(sessions.cancelledTurns).toHaveLength(0);

    bus.emit("session/event", {
      sessionId: runId,
      type: "tool/call",
      payload: { call: { id: "c-1", name: "shell" } },
    });
    memory = flow.activityOf(task.id);
    expect(memory.activity).toEqual({
      state: "tool",
      tool: "shell",
      since: memory.activity?.since,
    });
    expect(memory.activity?.since).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(flow.activityOf(task.id).activity?.state).toBe("tool");
    expect(runs.cancels()).toHaveLength(0);
  });

  it("the model in use is the one of the last request", async () => {
    const first = await createRunning("Model task one");
    const second = await createRunning("Model task two");
    const announce = vi.spyOn(unit.tasks, "announce");
    const header = async (sessionId: string, provider: string, model: string) => {
      await sessions.append(sessionId, "request/header", {
        header: { provider, model },
      });
      bus.emit("session/event", {
        sessionId,
        type: "request/header",
        payload: { header: { provider, model } },
      });
    };
    await header(first.runId, "provider-a", "first-model");
    await flush();
    expect(announce).toHaveBeenCalledTimes(1);
    await header(first.runId, "provider-a", "first-model");
    await flush();
    expect(announce).toHaveBeenCalledTimes(1);
    bus.emit("session/event", {
      sessionId: first.runId,
      type: "ai/routing-fallback",
      payload: { to: { provider: "provider-b", model: "reserve-model" } },
    });
    await header(first.runId, "provider-b", "reserve-model");
    await header(second.runId, "provider-c", "other-model");
    await flush();
    expect(flow.activityOf(first.task.id).reserve).toEqual({
      provider: "provider-b",
      model: "reserve-model",
    });
    expect(await flow.modelOf(first.runId)).toEqual({
      provider: "provider-b",
      model: "reserve-model",
    });
    expect(await flow.modelOf(second.runId)).toEqual({
      provider: "provider-c",
      model: "other-model",
    });

    const again = new TaskFlowService();
    const stopAgain = again.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (profiles.runtimeForRun as any)(id, place, ...args),
        list: async (...args: any[]) => (profiles.list as any)(...args),
      } as any,
      sessions: sessions as any,
      agents: agents as any,
      bus: bus as any,
    } as any);
    try {
      const readsBefore = new Map(sessions.historyReads);
      expect(await again.modelOf(first.runId)).toEqual({
        provider: "provider-b",
        model: "reserve-model",
      });
      expect(await again.modelOf(first.runId)).toEqual({
        provider: "provider-b",
        model: "reserve-model",
      });
      expect((sessions.historyReads.get(first.runId) ?? 0) - (readsBefore.get(first.runId) ?? 0)).toBe(1);
      expect(await again.modelOf(second.runId)).toEqual({
        provider: "provider-c",
        model: "other-model",
      });
      expect((sessions.historyReads.get(second.runId) ?? 0) - (readsBefore.get(second.runId) ?? 0)).toBe(1);
      expect(await again.modelOf("never-requested")).toBeUndefined();
      expect(await again.modelOf("never-requested")).toBeUndefined();
    } finally {
      stopAgain();
    }
  });

  it("a review and a lead leave no note", async () => {
    const { task, sessionId } = await createRunning("Reviewed task");
    const agentSession = sessionId;
    await sessions.createSession({
      sessionId: "review-1",
      title: "Review",
      model: "mock-model",
      taskId: task.id,
    });
    runs.views.set("review-1", {
      runId: "review-1",
      rootSessionId: "review-1",
      rootAgentId: workerId,
      status: "running",
      role: "review",
      taskId: task.id,
      turn: 1,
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
    } as AgenticRunView);
    const reviewResult = await flow.note("review-1", { did: "Looks fine" });
    expect(reviewResult.noted).toBe(false);

    await sessions.createSession({
      sessionId: "lead-1",
      title: "Lead",
      model: "mock-model",
      agentProfileId: workerId,
      orchestration: { teamId: "team-1" },
    });
    const leadResult = await flow.note("lead-1", { did: "Coordinating" });
    expect(leadResult.noted).toBe(false);
    expect(await notesOf(task.id)).toHaveLength(0);

    Injectables.register(
      {
        providerDescriptor: (id: string) =>
          id === "claude-cli" ? { ownTools: true } : undefined,
      },
      LLM_KEY,
      { singleton: true },
      true
    );
    (flow as any).reviews.set("review-1", { reviewer: workerId, round: 1, since: "x" });
    (flow as any).trackRun("review-1", task.id, "review-1");
    bus.emit("session/event", {
      sessionId: "review-1",
      type: "request/header",
      payload: { header: { provider: "claude-cli", model: "cli-model" } },
    });
    await flush();
    bus.emit("llm/stream", {
      sessionId: "review-1",
      chunk: { type: "text-delta", text: "NOTE: reviewer note\n" },
    });
    bus.emit("llm/stream", {
      sessionId: "review-1",
      chunk: { type: "reasoning-delta", text: "thinking" },
    });
    await flush();
    expect(await notesOf(task.id)).toHaveLength(0);
    expect(agentSession).toBeTruthy();
  });
});
