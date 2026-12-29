import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { CUT_TEXT } from "../../../../src/backend/core/task/wake";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  calls: Array<{ kind: string; runId?: string; input?: Record<string, any>; reason?: string }> = [];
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
      ...(request.role ? { role: request.role } : {}),
    });
    await this.sessions.append(runId, "turn/start", {
      inputId: request.messageId ?? `u-${runId}`,
    });
    await this.sessions.append(runId, "user/message", {
      id: request.messageId ?? `u-${runId}`,
      role: "user",
      content: String(request.prompt ?? ""),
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
    const current = this.views.get(runId);
    if (current?.status === "running") {
      const error = new Error("busy");
      (error as any).code = "BUSY";
      throw error;
    }
    if (!current) throw new Error(`unknown run ${runId}`);
    this.calls.push({ kind: "continue", runId, input });
    await this.sessions.append(runId, "agentic/run-continue", {
      prompt: input.prompt,
    });
    await this.sessions.append(runId, "turn/start", { inputId: input.messageId });
    await this.sessions.append(runId, "user/message", {
      id: input.messageId,
      role: "user",
      content: input.prompt,
    });
    const next = { ...current, turn: current.turn + 1, status: "running" } as AgenticRunView;
    this.views.set(runId, next);
    return next;
  }

  async cancel(runId: string, reason?: string) {
    const current = this.views.get(runId);
    this.calls.push({ kind: "cancel", runId, reason });
    // The run stops answering, but its end is given later by finish().
    if (current) this.views.set(runId, { ...current });
    return { runId, cancelled: current?.status === "running" };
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

  cancels() {
    return this.calls.filter((call) => call.kind === "cancel");
  }
  continues() {
    return this.calls.filter((call) => call.kind === "continue");
  }
  starts() {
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

describe("TaskFlowService activity and stall (fake clock)", () => {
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
  let reviewerId: string;
  let leadId: string;
  let answerable: any[];

  beforeEach(async () => {
    vi.useFakeTimers();
    answerable = [];
    unit = await bootScopingUnit("harness-task-stall");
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
    reviewerId = (
      await profiles.create({
        name: "Reviewer",
        persona: "Reviews.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    leadId = (
      await profiles.create({
        name: "Lead",
        persona: "Leads.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    workspaceId = await unit.newWorkspace("Stall workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    bus = new FakeBus();
    flow = new TaskFlowService();
    const rules = {
      teamId: "team-1",
      leadAgentId: leadId,
      reviewerOf: () => reviewerId,
      onFailureOf: () => "requester",
      approveSubtasks: "reviewer",
      approveMain: "person",
      reviewRounds: 2,
      reviewCriteria: "",
      tasksAtOnce: 3,
      delivery: "merge",
      rules: "",
      under: () => [],
      above: () => undefined,
      members: () => [leadId, workerId, reviewerId],
      instructionsOf: () => undefined,
      positionOf: () => "worker",
      phasesOf: () => [],
    };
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
      interactions: { answerable: () => answerable } as any,
      bus: bus as any,
      hierarchies: {
        rulesOf: async () => rules,
        defaults: () => ({ tasksAtOnce: 3 }),
      } as any,
    });
    flow.configure({ stallMinutes: 10 } as any);
  });

  afterEach(async () => {
    stop?.();
    vi.useRealTimers();
    await unit.dispose();
  });

  async function flush(): Promise<void> {
    for (let round = 0; round < 12; round += 1) {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
    }
  }

  async function createRunning(
    title: string,
    extra: Record<string, any> = {}
  ): Promise<{ task: TaskView; runId: string }> {
    const created = await unit.tasks.create({
      title,
      status: "todo",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    } as any);
    await unit.tasks.settle(created.id, {
      teamId: "team-1",
      ...extra,
    } as any);
    await flow.start(created.id, { by: "person" });
    await flush();
    const task = await unit.tasks.get(created.id);
    return { task, runId: task.runId! };
  }

  it("stops a run with no activity and tries again", async () => {
    const { runId } = await createRunning("Idle task");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels().map((call) => call.reason)).toEqual(["no activity"]);
    expect(runs.continues()).toHaveLength(0);
    runs.finish(runId, { status: "cancelled" });
    await flush();
    expect(runs.continues()).toHaveLength(1);
    expect(String(runs.continues()[0].input?.prompt)).toContain(
      "No activity for 10 minutes"
    );
  });

  it("an event or a piece of text arms it again", async () => {
    const { runId } = await createRunning("Active task");
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    bus.emit("session/event", {
      sessionId: runId,
      type: "assistant/message",
      payload: {},
    });
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(0);
    agents.partial.set(runId, 3);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(1);
  });

  it("waiting for an approval is not a stall", async () => {
    answerable = [{ kind: "approval" }];
    await createRunning("Approval task");
    await vi.advanceTimersByTimeAsync(50 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(0);
  });

  it("asking for the list of tasks is not activity", async () => {
    const { task } = await createRunning("Read task");
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await unit.tasks.list({});
    flow.activityOf(task.id);
    await flow.hasOpenTask(task.id);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(1);
  });

  it("a tool at work is not a stall, and one that never ends is", async () => {
    const { runId } = await createRunning("Tool task");
    bus.emit("session/event", {
      sessionId: runId,
      type: "tool/call",
      payload: { call: { id: "c-1", name: "shell" } },
    });
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(1);
  });

  it("a long command is not a stall, and one that never ends is", async () => {
    flow.configure({ stallMinutes: 20 } as any);
    const { runId } = await createRunning("Long command");
    bus.emit("session/event", {
      sessionId: runId,
      type: "tool/call",
      payload: { call: { id: "c-long", name: "shell" } },
    });
    await vi.advanceTimersByTimeAsync(70 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(1);
  });

  it("a review with no activity starts again", async () => {
    const created = await unit.tasks.create({
      title: "Review task",
      status: "in_progress",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
    } as any);
    await unit.tasks.settle(created.id, {
      teamId: "team-1",
      status: "in_review",
      holder: "agentic-99",
      rounds: 0,
      waiting: { on: "reviewer", who: reviewerId, why: "Review, round 1" },
    } as any);
    await sessions.createSession({
      sessionId: "agentic-99",
      title: "Review",
      model: "mock-model",
      taskId: created.id,
    });
    runs.views.set("agentic-99", {
      runId: "agentic-99",
      rootSessionId: "agentic-99",
      rootAgentId: reviewerId,
      status: "running",
      role: "review",
      taskId: created.id,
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
    (flow as any).trackRun("agentic-99", created.id, "agentic-99");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels().map((call) => call.reason)).toEqual(["no activity"]);
    runs.finish("agentic-99", { status: "cancelled" });
    await flush();
    expect(runs.starts().filter((call) => runs.views.get(call.runId!)?.role === "review")).toHaveLength(1);
    expect(
      (await unit.tasks.wholeThread(created.id)).some(
        (row) =>
          row.kind === "verdict" &&
          row.facts?.verdict === "failed" &&
          row.text.includes("No activity for 10 minutes")
      )
    ).toBe(true);
  });

  it("a run whose tools are told by its provider is not a stall", async () => {
    const { runId } = await createRunning("CLI task");
    for (let round = 0; round < 3; round += 1) {
      await vi.advanceTimersByTimeAsync(9 * 60_000);
      flow.noteActivity(runId);
      flow.noteActivity(runId, { id: "t-1", name: "Bash" });
      flow.noteActivity(runId, { id: "t-1", name: "Bash", done: true });
    }
    await vi.advanceTimersByTimeAsync(9 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(1);
  });

  it("a lead with no activity goes on once, and then waits for the person", async () => {
    const sessionId = "lead-stall";
    await sessions.createSession({
      sessionId,
      title: "Lead",
      model: "mock-model",
      agentProfileId: leadId,
      workspaceId,
      orchestration: { teamId: "team-1" },
    });
    const main = await unit.tasks.create({
      title: "Main",
      status: "in_progress",
      kind: "work",
      agentProfileId: leadId,
      workspaceId,
    } as any);
    await unit.tasks.settle(main.id, {
      teamId: "team-1",
      sessionId,
    } as any);
    await sessions.append(sessionId, "turn/start", { inputId: "u-1" });
    await sessions.append(sessionId, "user/message", {
      id: "u-1",
      role: "user",
      content: "go",
    });
    await (flow as any).watchLeadTurn(sessionId);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(sessions.cancelledTurns).toEqual([`${sessionId}:no activity`]);
    expect(agents.turns).toHaveLength(1);
    expect(agents.turns[0].content).toBe(CUT_TEXT);
    expect(agents.turns[0].id).toBe(`task-cut-${sessionId}-0`);
    // Its next turn also shows no activity: the main task waits for the person.
    await (flow as any).watchLeadTurn(sessionId);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(sessions.cancelledTurns).toHaveLength(2);
    const after = await unit.tasks.get(main.id);
    expect(after.status).toBe("blocked");
    expect(after.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The lead did not answer for 10 minutes",
    });
    expect(agents.turns).toHaveLength(1);
  });

  it("the next try begins only after the stopped run ended", async () => {
    const { runId } = await createRunning("Ending task");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(runs.cancels()).toHaveLength(1);
    expect(runs.continues()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    await flush();
    expect(runs.continues()).toHaveLength(0);
    runs.finish(runId, { status: "cancelled" });
    await flush();
    expect(runs.continues()).toHaveLength(1);
  });
});
