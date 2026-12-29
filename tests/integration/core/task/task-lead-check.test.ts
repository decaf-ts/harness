import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { TaskView } from "../../../../src/backend/core/task/types";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSessions {
  sessions = new Map<string, Record<string, any>>();
  events = new Map<
    string,
    Array<{ type: string; payload: Record<string, any>; ts: number }>
  >();
  closing = false;
  turnRunning = new Set<string>();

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
  cancelRunningTurns = (): void => undefined;
}

class FakeRuns {
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>) {
    const runId = `agentic-${++this.counter}`;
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

  async continueRun(runId: string) {
    const current = this.views.get(runId);
    if (!current) throw new Error(`unknown run ${runId}`);
    return current;
  }

  async cancel(runId: string) {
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
    await this.sessions.append(sessionId, "turn/start", { inputId: input.id });
    await this.sessions.append(sessionId, "user/message", {
      id: input.id,
      role: "user",
      content: input.content,
    });
    options.onInputCommitted?.();
    await this.sessions.append(sessionId, "turn/end", { reason: "stop" });
    return {};
  }

  partialText() {
    return undefined;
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

describe("TaskFlowService check of the lead (fake clock)", () => {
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
  let leadId: string;
  let rules: Record<string, any>;

  beforeEach(async () => {
    vi.useFakeTimers();
    unit = await bootScopingUnit("harness-task-lead-check");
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
    leadId = (
      await profiles.create({
        name: "Lead",
        persona: "Leads.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      })
    ).id;
    workspaceId = await unit.newWorkspace("Lead check workspace");
    sessions = new FakeSessions();
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    bus = new FakeBus();
    rules = {
      teamId: "team-1",
      leadAgentId: leadId,
      reviewerOf: () => undefined,
      onFailureOf: () => "requester",
      approveSubtasks: "reviewer",
      approveMain: "person",
      reviewRounds: 2,
      reviewCriteria: "",
      tasksAtOnce: 12,
      delivery: "merge",
      rules: "",
      leadCheckMinutes: undefined as number | undefined,
      under: () => [],
      above: () => undefined,
      members: () => [leadId, workerId],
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
    vi.useRealTimers();
    await unit.dispose();
  });

  async function flush(): Promise<void> {
    for (let round = 0; round < 20; round += 1) {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
    }
  }

  async function setup(
    name: string
  ): Promise<{
    leadSession: string;
    main: TaskView;
    sub: TaskView;
    subSession: string;
  }> {
    const leadSession = `lead-${name}`;
    await sessions.createSession({
      sessionId: leadSession,
      title: `Lead ${name}`,
      model: "mock-model",
      agentProfileId: leadId,
      workspaceId,
      orchestration: { teamId: "team-1" },
    });
    const main = await unit.tasks.create({
      title: `Main ${name}`,
      status: "in_progress",
      kind: "work",
      agentProfileId: leadId,
      workspaceId,
    });
    await unit.tasks.settle(main.id, {
      teamId: "team-1",
      sessionId: leadSession,
    });
    const sub = await unit.tasks.create({
      title: `Sub ${name}`,
      status: "todo",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
      parentId: main.id,
    });
    await unit.tasks.settle(sub.id, {
      teamId: "team-1",
      requesterSessionId: leadSession,
    });
    await flow.start(sub.id, { by: "person" });
    await flush();
    const started = await unit.tasks.get(sub.id);
    return {
      leadSession,
      main: await unit.tasks.get(main.id),
      sub: started,
      subSession: started.sessionId!,
    };
  }

  function turnsOf(leadSession: string) {
    return agents.turns.filter((turn) => turn.sessionId === leadSession);
  }

  it("the lead is woken only by a new note", async () => {
    rules.leadCheckMinutes = undefined;
    const off = await setup("off");
    await flow.note(off.subSession, { did: "no check note" });
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    await flush();
    expect(turnsOf(off.leadSession)).toHaveLength(0);

    rules.leadCheckMinutes = 5;
    const one = await setup("one");
    await flow.note(one.subSession, { did: "first note" });
    await flush();
    await vi.advanceTimersByTimeAsync(120_000);
    const two = await unit.tasks.create({
      title: "Second sub",
      status: "todo",
      kind: "work",
      agentProfileId: workerId,
      workspaceId,
      parentId: one.main.id,
    });
    await unit.tasks.settle(two.id, {
      teamId: "team-1",
      requesterSessionId: one.leadSession,
    });
    await flow.start(two.id, { by: "person" });
    await flush();
    const second = await unit.tasks.get(two.id);
    await flow.note(second.sessionId!, { did: "second note" });
    await flush();
    const noteB = (await unit.tasks.wholeThread(two.id)).find(
      (row) => row.kind === "note"
    )!;
    const subA = await unit.tasks.get(one.sub.id);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    let turns = turnsOf(one.leadSession);
    expect(turns).toHaveLength(1);
    expect(turns[0].content).toContain(
      "Progress, asked for by your team. Nothing ended and nothing waits for you."
    );
    expect(turns[0].content).toContain(
      `- ${one.sub.title} [${one.sub.id}]: first note (5 min ago)`
    );
    expect(turns[0].content).toContain(
      `- Second sub [${two.id}]: second note (3 min ago)`
    );
    expect(turns[0].content).toContain(
      "End your turn, unless a note shows that the work goes the wrong way: then use task_message."
    );
    expect(turns[0].content.indexOf(one.sub.id)).toBeLessThan(
      turns[0].content.indexOf(two.id)
    );
    expect(turns[0].id).toBe(`task-check-${one.main.id}-${noteB.createdAt}`);
    expect((await unit.tasks.get(one.main.id)).notesToldAt).toBe(
      noteB.createdAt
    );

    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(1);

    await flow.note(second.sessionId!, { did: "while it works" });
    sessions.turnRunning.add(one.leadSession);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(1);
    sessions.turnRunning.delete(one.leadSession);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    turns = turnsOf(one.leadSession);
    expect(turns).toHaveLength(2);
    expect(turns[1].content).toContain("- Second sub");
    expect(turns[1].content).not.toContain(one.sub.id);

    await flow.note(second.sessionId!, { did: "due note" });
    await unit.tasks.settle(one.sub.id, { notice: "due" });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(2);
    await unit.tasks.settle(one.sub.id, { notice: "sent" });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(3);
    expect(turnsOf(one.leadSession)[2].content).toContain("due note");
    expect(subA.status).toBe("in_progress");

    const before = turnsOf(one.leadSession).length;
    stop();
    const again = new TaskFlowService();
    stop = again.initialize({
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
    again.configure({ stallMinutes: 0, checkMinutes: 0 } as any);
    await again.recover();
    await flush();
    const restartedSecond = await unit.tasks.get(two.id);
    (again as any).trackRun(
      restartedSecond.sessionId!,
      two.id,
      restartedSecond.runId!
    );
    (again as any).trackRun(subA.sessionId!, subA.id, subA.runId!);
    await flush();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(before);
    await again.note(restartedSecond.sessionId!, { did: "after restart" });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(before + 1);
    const last = turnsOf(one.leadSession)[before];
    expect(last.content).toContain("after restart");
    expect(last.content).not.toContain("due note");
  });

  it("a turn that starts while the wake is queued is not queued again", async () => {
    rules.leadCheckMinutes = 5;
    const one = await setup("busy");
    await flow.note(one.subSession, { did: "busy note" });
    await flush();
    let checks = 0;
    const original = sessions.isTurnRunning;
    sessions.isTurnRunning = (id: string) => {
      if (id === one.leadSession) {
        checks += 1;
        return checks > 1;
      }
      return original(id);
    };
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(0);
    sessions.isTurnRunning = original;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(one.leadSession)).toHaveLength(1);
  });

  it("ends with the last open task", async () => {
    rules.leadCheckMinutes = 5;
    const setupOne = await setup("end");
    await flow.note(setupOne.subSession, { did: "still open" });
    await flush();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(setupOne.leadSession)).toHaveLength(1);
    await unit.tasks.settle(setupOne.sub.id, { status: "cancelled" });
    await flush();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(setupOne.leadSession)).toHaveLength(1);
    expect((flow as any).leadChecks.size).toBe(0);
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    await flush();
    expect(turnsOf(setupOne.leadSession)).toHaveLength(1);
  });

  it("changed in the team, it holds from the next one", async () => {
    rules.leadCheckMinutes = 5;
    const setupOne = await setup("change");
    await flow.note(setupOne.subSession, { did: "first wait" });
    await flush();
    rules.leadCheckMinutes = 0;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(setupOne.leadSession)).toHaveLength(0);
    expect((flow as any).leadChecks.size).toBe(0);

    rules.leadCheckMinutes = 10;
    await unit.tasks.settle(setupOne.main.id, { notesToldAt: 0 });
    await flush();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(setupOne.leadSession)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await flush();
    expect(turnsOf(setupOne.leadSession)).toHaveLength(1);
    expect(turnsOf(setupOne.leadSession)[0].content).toContain("first wait");
  });
});
