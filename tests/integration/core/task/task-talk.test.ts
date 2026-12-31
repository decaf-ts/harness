import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { AgenticRunError } from "../../../../src/backend/core/agentic/errors";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import type { TaskFlowDependencies } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskError } from "../../../../src/backend/core/task/errors";
import { orchestrationUsage } from "../../../../src/backend/core/task/usage";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { TASK_KINDS } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface RecordedCall {
  kind: "start" | "continue" | "cancel";
  runId?: string;
  request?: Record<string, any>;
  input?: Record<string, any>;
  reason?: string;
}

class FakeRuns {
  calls: RecordedCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;
  failStart?: unknown[];
  /** Runs started and not ended or cancelled since. */
  active = new Set<string>();

  constructor(
    private readonly sessions: SessionLogService,
    private readonly profiles: AgentProfileService
  ) {}

  async start(request: Record<string, any>) {
    if (this.failStart?.length) throw this.failStart.shift();
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, request });
    const runtime = await this.profiles.runtimeForRun(request.rootAgentId);
    await this.sessions.createSession({
      sessionId: runId,
      title: request.label ?? "Work conversation",
      model: "mock-model",
      status: "active",
      origin: "agentic",
      agentProfileId: request.rootAgentId,
      agentRevision: runtime.revision,
      ...(request.taskId ? { taskId: request.taskId } : {}),
      ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}),
      ...(request.parentSessionId
        ? { parentSessionId: request.parentSessionId }
        : {}),
    });
    await this.sessions.append(runId, "agentic/run-start", {
      runId,
      taskId: request.taskId,
      role: request.role,
    });
    await this.sessions.append(runId, "turn/start", {
      turnId: `${runId}:1`,
      sessionId: runId,
      inputId: request.messageId,
    });
    const view: AgenticRunView = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      role: request.role,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 3,
        maxChildren: 3,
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
    } as AgenticRunView;
    this.views.set(runId, view);
    this.active.add(runId);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>) {
    const current = this.views.get(runId)!;
    if (this.active.has(runId)) {
      throw new AgenticRunError(`Agentic run "${runId}" is busy`, "BUSY");
    }
    const history = await this.sessions.history(runId);
    const already = history.some(
      (event: any) =>
        event.type === "user/message" &&
        input.messageId &&
        event.payload?.id === input.messageId
    );
    if (already) return current;
    this.calls.push({ kind: "continue", runId, input });
    const taskId = input.source?.taskId ?? current.taskId;
    await this.sessions.append(runId, "user/message", {
      id: input.messageId,
      role: "user",
      content: input.prompt,
      source: input.source,
    });
    await this.sessions.append(runId, "turn/start", {
      turnId: `${runId}:${current.turn + 1}`,
      sessionId: runId,
      inputId: input.messageId,
    });
    if (taskId && taskId !== current.taskId) {
      await this.sessions.updateSession(runId, { taskId });
    }
    const next = {
      ...current,
      turn: current.turn + 1,
      status: "running",
      content: undefined,
      ...(taskId ? { taskId } : {}),
    } as AgenticRunView;
    this.views.set(runId, next);
    this.active.add(runId);
    return next;
  }

  async cancel(runId: string, reason?: string) {
    this.calls.push({ kind: "cancel", runId, reason });
    const active = this.active.delete(runId);
    if (active) this.finish(runId, { status: "cancelled" });
    return { runId, cancelled: active };
  }

  async get(runId: string) {
    return this.views.get(runId)!;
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
    this.active.delete(runId);
    void this.sessions
      .append(runId, "turn/end", {
        turnId: `${runId}:${view.turn}`,
        status: view.status,
      })
      .catch(() => undefined);
    for (const listener of [...this.listeners]) listener(view);
    return view;
  }

  starts() {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues() {
    return this.calls.filter((call) => call.kind === "continue");
  }

  cancels() {
    return this.calls.filter((call) => call.kind === "cancel");
  }
}

interface AgentCall {
  sessionId: string;
  content: string;
  id?: string;
  source?: { kind?: string; taskId?: string };
}

class FakeAgents {
  calls: AgentCall[] = [];
  private readonly running = new Map<string, Array<() => void>>();

  constructor(
    private readonly sessions: SessionLogService,
    private readonly bus: EventBus
  ) {}

  async runTurn(
    sessionId: string,
    input: { content: string; id?: string; message?: Record<string, unknown> },
    options: {
      onInputCommitted?: () => void;
      inputGuard?: (message: unknown) => boolean | Promise<boolean>;
    } = {}
  ) {
    const message = input.message ?? {
      id: input.id,
      role: "user",
      content: input.content,
    };
    this.calls.push({
      sessionId,
      content: input.content,
      id: input.id,
      source: message.source as { kind?: string; taskId?: string } | undefined,
    });
    if (options.inputGuard) {
      const allowed = await options.inputGuard(message);
      if (!allowed) return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
    const release = this.sessions.beginTurn(
      sessionId,
      new AbortController(),
      input.id
    );
    const list = this.running.get(sessionId) ?? [];
    list.push(release);
    this.running.set(sessionId, list);
    options.onInputCommitted?.();
    return { cancelled: false };
  }

  async endTurn(sessionId: string) {
    const list = this.running.get(sessionId) ?? [];
    this.running.delete(sessionId);
    for (const release of list) release();
    await this.bus.dispatch(SESSION_LIVE_CHANNEL, { sessionId });
  }
}

async function drain(service: TaskFlowService, rounds = 160): Promise<void> {
  let quiet = 0;
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    const queues = service as unknown as {
      taskQueues: Map<string, Promise<void>>;
      wakeQueues: Map<string, Promise<void>>;
      talkQueues: Map<string, Promise<void>>;
      pairQueues: Map<string, Promise<void>>;
      choosing: Promise<void>;
    };
    await Promise.allSettled([
      ...queues.taskQueues.values(),
      ...queues.wakeQueues.values(),
      ...queues.talkQueues.values(),
      ...queues.pairQueues.values(),
      queues.choosing,
    ]);
    await new Promise((resolve) => setImmediate(resolve));
    if (
      queues.taskQueues.size === 0 &&
      queues.wakeQueues.size === 0 &&
      queues.pairQueues.size === 0
    ) {
      quiet += 1;
      if (quiet >= 3) return;
    } else {
      quiet = 0;
    }
  }
  throw new TaskError("the flow never settled");
}

describe("one agent asks another: talk", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let flow: TaskFlowService;
  let stops: Array<() => void>;
  let archived: Set<string>;
  let agent: { id: string; name: string };
  let other: { id: string; name: string };
  let requester: { id: string; name: string };

  function initializeFlow(): TaskFlowService {
    const service = new TaskFlowService();
    stops.push(
      service.initialize({
        tasks: unit.tasks,
        runs: runs as unknown as TaskFlowDependencies["runs"],
        profiles,
        sessions,
        agents: agents as unknown as TaskFlowDependencies["agents"],
        bus,
        permissions: {
          approveAgentStart: async (
            mode: string | undefined,
            approve?: () => Promise<unknown>
          ) => {
            if ((mode === "auto" || mode === "full") && approve) await approve();
          },
        } as any,
        hierarchies: {
          rulesOf: async () => ({
            leadAgentId: requester.id,
            tasksAtOnce: 4,
            onFailureOf: () => "requester",
            under: (id: string) =>
              id === requester.id
                ? [agent.id, other.id]
                : id === agent.id
                  ? [other.id]
                  : [],
            members: () => [requester.id, agent.id, other.id],
          }),
          defaults: () => ({ tasksAtOnce: 4 }),
          list: async () => [{ id: "team-1" }],
        } as any,
        archived: (sessionId: string) => archived.has(sessionId),
      })
    );
    return service;
  }

  async function newConversation(
    title: string,
    extra: Record<string, any> = {}
  ) {
    return sessions.createSession({
      title,
      model: "mock-model",
      status: "active",
      agentProfileId: requester.id,
      ...extra,
    });
  }

  async function newAgent(name: string) {
    const created = await profiles.create({
      name,
      persona: "Answers questions.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    return { id: created.id, name };
  }

  async function makeTask(input: Record<string, any>): Promise<TaskView> {
    const { sessionId, requesterSessionId, teamId, runId, ...rest } = input;
    const created = await unit.tasks.create(rest);
    await unit.tasks.settle(created.id, {
      ...(sessionId !== undefined ? { sessionId } : {}),
      ...(requesterSessionId !== undefined
        ? { requesterSessionId }
        : {}),
      ...(teamId !== undefined ? { teamId } : {}),
      ...(runId !== undefined ? { runId } : {}),
    });
    return unit.tasks.get(created.id);
  }

  async function ask(
    sessionId: string,
    target: { id: string },
    text: string,
    extra: { answerOnly?: boolean; label?: string } = {}
  ) {
    const asked = await flow.talk(
      { sessionId },
      { agentProfileId: target.id, text, ...extra }
    );
    await drain(flow);
    return asked;
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-talk");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    bus = Service.get<EventBus>("harness-event-bus");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    archived = new Set();
    requester = await newAgent("Requester");
    agent = await newAgent("Answerer");
    other = await newAgent("Other");
    runs = new FakeRuns(sessions, profiles);
    agents = new FakeAgents(sessions, bus);
    stops = [];
    flow = initializeFlow();
  });

  afterEach(async () => {
    while (stops.length) stops.pop()!();
    await unit.dispose();
  });

  it("is on no board and its cost counts", async () => {
    const asker = await newConversation("Person", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: requester.id,
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: asker.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    const child = await makeTask({
      title: "Child",
      status: "done",
      parentId: main.id,
      agentProfileId: agent.id,
      requesterSessionId: asker.sessionId,
    });
    const asked = await ask(asker.sessionId, agent, "What changed?");
    const task = await unit.tasks.get(asked.taskId);
    expect(task.kind).toBe("talk");
    expect(task.status).toBe("in_progress");
    expect(task.requesterSessionId).toBe(asker.sessionId);
    expect(task.agentProfileId).toBe(agent.id);
    expect(task.parentId).toBe(main.id);
    expect(task.answerOnly).toBeUndefined();
    expect(await unit.tasks.list({})).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: task.id })])
    );
    const columns = await unit.board.view({});
    expect(
      columns.columns.flatMap((column) => column.tasks).map((entry) => entry.id)
    ).not.toContain(task.id);
    const graph = await unit.tasks.graph({});
    expect(graph.nodes.find((node) => node.id === task.id)).toBeUndefined();
    expect(
      (await unit.tasks.list({ kinds: ["talk"] })).map((entry) => entry.id)
    ).toEqual([task.id]);
    const all = await unit.tasks.list({ kinds: TASK_KINDS });
    const report = await unit.tasks.say({
      taskId: task.id,
      kind: "report",
      author: agent.id,
      text: "An answer",
    });
    expect(report).toBeTruthy();
    const rows = [
      {
        id: "r1",
        provider: "mock",
        model: "mock-model",
        taskId: task.id,
        sessionId: task.sessionId,
        agentId: agent.id,
        inputTokens: 1,
        outputTokens: 1,
        totalCost: 2,
        currency: "USD",
        priceKnown: true,
        createdAt: Date.now(),
      },
      {
        id: "r2",
        provider: "mock",
        model: "mock-model",
        taskId: child.id,
        agentId: agent.id,
        inputTokens: 1,
        outputTokens: 1,
        totalCost: 1,
        currency: "USD",
        priceKnown: true,
        createdAt: Date.now(),
      },
    ] as CostRow[];
    const usage = orchestrationUsage({
      sessionId: asker.sessionId,
      rows,
      tasks: all,
      reports: new Map([[task.id, 1]]),
    });
    expect(usage.finished).toBe(1);
    expect(usage.tasks.map((entry) => entry.taskId)).not.toContain(task.id);
    expect(usage.tasks.map((entry) => entry.taskId)).toContain(child.id);
    expect(
      usage.rows.reduce((sum, group) => sum + group.totalCost, 0)
    ).toBe(3);
    expect(
      usage.rows.some(
        (group) =>
          group.taskId === task.id && group.totalCost === 2
      )
    ).toBe(true);
  });

  it("the same pair goes on in the same conversation", async () => {
    const asker = await newConversation("Person");
    const first = await ask(asker.sessionId, agent, "First question");
    const runId = runs.starts()[0].runId!;
    runs.finish(runId, { status: "done", content: "First answer" });
    await drain(flow);
    const second = await ask(asker.sessionId, agent, "Second question");
    expect(runs.starts()).toHaveLength(1);
    const continued = runs.continues().filter(
      (call) => call.input?.source?.taskId === second.taskId
    );
    expect(continued).toHaveLength(1);
    expect(continued[0].runId).toBe(runId);
    const stored = await unit.tasks.get(second.taskId);
    expect(stored.runId).toBe(runId);
    expect(stored.sessionId).toBe(runId);
    expect(first.taskId).not.toBe(second.taskId);
  });

  it("two requests at once take two conversations", async () => {
    const asker = await newConversation("Person");
    const asked = await Promise.all([
      flow.talk(
        { sessionId: asker.sessionId },
        { agentProfileId: agent.id, text: "First" }
      ),
      flow.talk(
        { sessionId: asker.sessionId },
        { agentProfileId: agent.id, text: "Second" }
      ),
    ]);
    expect(asked).toHaveLength(2);
    await drain(flow);
    const firstTask = await unit.tasks.get(asked[0].taskId);
    const secondTask = await unit.tasks.get(asked[1].taskId);
    await drain(flow);
    expect(firstTask.id).not.toBe(secondTask.id);
    expect(runs.starts()).toHaveLength(2);
    expect(runs.continues()).toHaveLength(0);
    expect(new Set(runs.starts().map((call) => call.runId)).size).toBe(2);
  });

  it("a new revision of the agent takes another conversation", async () => {
    const asker = await newConversation("Person");
    const first = await ask(asker.sessionId, agent, "Before the revision");
    const firstRun = runs.starts().find(
      (call) => call.request?.taskId === first.taskId
    )!.runId!;
    runs.finish(firstRun, { status: "done", content: "First answer" });
    await drain(flow);
    await profiles.update(agent.id, { persona: "Answers with a new revision." });
    await profiles.publish(agent.id);
    const second = await ask(asker.sessionId, agent, "After the revision");
    expect(runs.starts()).toHaveLength(2);
    const secondStart = runs.starts().find(
      (call) => call.request?.taskId === second.taskId
    )!;
    expect(secondStart.runId).not.toBe(firstRun);
    expect(
      runs
        .continues()
        .filter((call) => call.input?.source?.taskId === second.taskId)
    ).toHaveLength(0);
    expect((await unit.tasks.get(second.taskId)).runId).toBe(secondStart.runId);
  });

  it("cancelling the card above cancels the talks it asked", async () => {
    const lead = await newConversation("Lead", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: requester.id,
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: requester.id,
      teamId: "team-1",
    });
    const asked = await ask(lead.sessionId, agent, "A question under main");
    expect((await unit.tasks.get(asked.taskId)).status).toBe("in_progress");
    await flow.cancel(main.id, { by: "person" });
    await drain(flow);
    const talk = await unit.tasks.get(asked.taskId);
    expect(talk.status).toBe("cancelled");
    expect(talk.endedBy).toBe("stopped");
  });

  it("a rewind does not move a consult of the source", async () => {
    const source = await newConversation("Source");
    const target = await newConversation("Target");
    const consult = await unit.tasks.consult({
      title: "A consult",
      description: "Check something",
      agentProfileId: agent.id,
      requesterSessionId: source.sessionId,
      sessionId: "consult-child-rewind",
      holder: "consult-child-rewind",
    });
    expect(consult.kind).toBe("consult");
    await flow.moveRequester(source.sessionId, target.sessionId);
    await drain(flow);
    const stored = await unit.tasks.get(consult.id);
    expect(stored.requesterSessionId).toBe(source.sessionId);
    expect(stored.sessionId).toBe("consult-child-rewind");
    expect(stored.status).toBe("in_progress");
  });

  it("the same request twice is one", async () => {
    const asker = await newConversation("Person");
    const first = await ask(asker.sessionId, agent, "Same text");
    const second = await flow.talk(
      { sessionId: asker.sessionId },
      { agentProfileId: agent.id, text: "Same text" }
    );
    expect(second.existing).toBe(true);
    expect(second.taskId).toBe(first.taskId);
    const third = await flow.talk(
      { sessionId: asker.sessionId },
      { agentProfileId: agent.id, text: "Another text" }
    );
    expect(third.existing).toBe(false);
    const refused = await flow
      .talk(
        { sessionId: asker.sessionId },
        { agentProfileId: other.id, text: "   " }
      )
      .catch((error: unknown) => error);
    expect((refused as Error).message).toContain(
      "The message must have 1 to 20,000 characters"
    );
  });

  it("one wake with every answer", async () => {
    const asker = await newConversation("Person");
    const first = await ask(asker.sessionId, agent, "Question one");
    const second = await ask(asker.sessionId, other, "Question two");
    const runA = runs.starts().find(
      (call) => call.request?.taskId === first.taskId
    )!.runId!;
    const runB = runs.starts().find(
      (call) => call.request?.taskId === second.taskId
    )!.runId!;
    runs.finish(runA, { status: "done", content: "Answer one" });
    await drain(flow);
    expect(agents.calls.filter((call) => call.source?.kind === "consult")).toHaveLength(0);
    runs.finish(runB, { status: "done", content: "Answer two" });
    await drain(flow);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === asker.sessionId && call.source?.kind === "consult"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(`- ${agent.name} [${first.taskId}]:\nAnswer one`);
    expect(wakes[0].content).toContain(`- ${other.name} [${second.taskId}]:\nAnswer two`);
    expect(wakes[0].source?.taskId).toBe(first.taskId);
    await agents.endTurn(asker.sessionId);
    await drain(flow);
  });

  it("an agent that asked others answers after its own wake", async () => {
    const asker = await newConversation("Person");
    const asked = await ask(asker.sessionId, agent, "Do the work");
    const run = runs.starts().find(
      (call) => call.request?.taskId === asked.taskId
    )!.runId!;
    const runSession = run;
    const nested = await ask(runSession, other, "Nested question");
    const nestedRun = runs.starts().find(
      (call) => call.request?.taskId === nested.taskId
    )!.runId!;
    runs.finish(run, { status: "done", content: "Waiting for the nested answer" });
    await drain(flow);
    runs.finish(nestedRun, { status: "done", content: "Nested answer" });
    await drain(flow);
    const wakeForRun = runs
      .continues()
      .filter(
        (call) => call.runId === run && call.input?.source?.taskId === asked.taskId
      );
    expect(wakeForRun).toHaveLength(1);
    expect(wakeForRun[0].input?.prompt).toContain("Nested answer");
    runs.finish(run, { status: "done", content: "Final answer" });
    await drain(flow);
    const final = await unit.tasks.get(asked.taskId);
    expect(final.status).toBe("done");
    expect(final.endedBy).toBeUndefined();
    const wakes = agents.calls.filter(
      (call) => call.sessionId === asker.sessionId && call.source?.kind === "consult"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("Final answer");
  });

  it("an agent on a task of a team asks, ends its turn and rests: no status line is asked, no failure is counted, and its wake has the answer", async () => {
    const lead = await newConversation("Lead", {
      orchestration: { teamId: "team-1", worktrees: false },
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    const worker = await makeTask({
      title: "Worker",
      status: "in_progress",
      sessionId: "worker-run-1",
      agentProfileId: agent.id,
      teamId: "team-1",
      parentId: main.id,
      requesterSessionId: lead.sessionId,
      runId: "worker-run-1",
    });
    await sessions.createSession({
      sessionId: "worker-run-1",
      title: "Worker conversation",
      model: "mock-model",
      status: "active",
      origin: "agentic",
      taskId: worker.id,
      agentProfileId: agent.id,
    });
    runs.calls.push({ kind: "start", runId: "worker-run-1", request: { taskId: worker.id } });
    runs.views.set("worker-run-1", {
      runId: "worker-run-1",
      rootSessionId: "worker-session-1",
      rootAgentId: agent.id,
      status: "running",
      taskId: worker.id,
      turn: 1,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: { maxDepth: 3, maxChildren: 3, maxSteps: 4, maxTokens: 1000, maxOutputTokensPerCall: 1000 },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    } as AgenticRunView);
    const nested = await ask("worker-run-1", other, "Help me");
    const nestedRun = runs.starts().find(
      (call) => call.request?.taskId === nested.taskId
    )!.runId!;
    runs.finish("worker-run-1", {
      status: "done",
      content: "I asked the other agent and rest.",
    });
    await drain(flow);
    const rested = await unit.tasks.get(worker.id);
    expect(rested.status).toBe("in_progress");
    expect(rested.attempts ?? 0).toBe(0);
    expect(rested.holder).toBeUndefined();
    const prompted = runs
      .continues()
      .filter((call) => call.runId === "worker-run-1");
    expect(prompted).toHaveLength(0);
    runs.finish(nestedRun, { status: "done", content: "The help" });
    await drain(flow);
    const woken = runs
      .continues()
      .filter((call) => call.runId === "worker-run-1");
    expect(woken).toHaveLength(1);
    expect(woken[0].input?.prompt).toContain("The help");
  });

  it("the main task of a lead does not end with a talk open", async () => {
    const lead = await newConversation("Lead", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: agent.id,
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    const asked = await ask(lead.sessionId, other, "A question");
    const run = runs.starts().find(
      (call) => call.request?.taskId === asked.taskId
    )!.runId!;
    await flow.wake(lead.sessionId);
    await drain(flow);
    expect((await unit.tasks.get(main.id)).status).toBe("in_progress");
    runs.finish(run, { status: "done", content: "The answer" });
    await drain(flow);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === lead.sessionId && call.source?.kind === "task"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("The answer");
  });

  it("a lead conversation with an ended main uses the open main for its talks and wake", async () => {
    const lead = await newConversation("Lead", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: agent.id,
    });
    const ended = await makeTask({
      title: "Ended main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    await unit.tasks.settle(ended.id, { status: "cancelled" });
    expect(await unit.tasks.mainTaskOf(lead.sessionId)).toBeUndefined();
    const main = await makeTask({
      title: "Open main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    expect((await unit.tasks.mainTaskOf(lead.sessionId))?.id).toBe(main.id);
    const asked = await ask(lead.sessionId, other, "What is new?");
    const task = await unit.tasks.get(asked.taskId);
    expect(task.parentId).toBe(main.id);
    const run = runs.starts().find(
      (call) => call.request?.taskId === asked.taskId
    )!.runId!;
    await flow.wake(lead.sessionId);
    await drain(flow);
    expect((await unit.tasks.get(main.id)).status).toBe("in_progress");
    runs.finish(run, { status: "done", content: "The open answer" });
    await drain(flow);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === lead.sessionId && call.source?.kind === "task"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("The open answer");
  });

  it("with answerOnly it changes nothing and asks nobody", async () => {
    const asker = await newConversation("Person");
    const asked = await ask(asker.sessionId, agent, "Just answer", {
      answerOnly: true,
    });
    const task = await unit.tasks.get(asked.taskId);
    expect(task.answerOnly).toBe(true);
    const start = runs.starts().find(
      (call) => call.request?.taskId === asked.taskId
    )!;
    expect(start.request?.role).toBe("answer");
    const runId = start.runId!;
    expect((task.description ?? "").length).toBeGreaterThan(0);
    expect(await flow.readsOnly(runId)).toBe(true);
    expect(await flow.readsOnly(asker.sessionId)).toBe(false);
    const refused = await flow
      .talk(
        { sessionId: runId },
        { agentProfileId: other.id, text: "Ask another" }
      )
      .catch((error: unknown) => error);
    expect((refused as Error).message).toContain(
      "You were asked a question: answer it, and ask nobody"
    );
    const frozen = await unit.tasks.create({
      title: "Frozen",
      status: "todo",
      agentProfileId: agent.id,
    });
    expect(frozen.status).toBe("todo");
  });

  it("a stop by the person wakes a task and not a main conversation", async () => {
    const mainConversation = await newConversation("Person");
    const mainTalk = await ask(mainConversation.sessionId, other, "Main question");
    await flow.cancel(mainTalk.taskId, { by: "person" });
    await drain(flow);
    expect(
      agents.calls.filter(
        (call) => call.sessionId === mainConversation.sessionId
      )
    ).toHaveLength(0);
    const cancelled = await unit.tasks.get(mainTalk.taskId);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.endedBy).toBe("stopped");
    expect(cancelled.notice).toBe("due");

    const lead = await newConversation("Lead", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: agent.id,
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });

    const worker = await makeTask({
      title: "Worker",
      status: "in_progress",
      sessionId: "worker-run-stop",
      agentProfileId: agent.id,
      teamId: "team-1",
      parentId: main.id,
      requesterSessionId: lead.sessionId,
      runId: "worker-run-stop",
    });
    await sessions.createSession({
      sessionId: "worker-run-stop",
      title: "Worker conversation",
      model: "mock-model",
      status: "active",
      origin: "agentic",
      taskId: worker.id,
      agentProfileId: agent.id,
    });
    runs.calls.push({ kind: "start", runId: "worker-run-stop", request: { taskId: worker.id } });
    runs.views.set("worker-run-stop", {
      runId: "worker-run-stop",
      rootSessionId: "worker-run-stop",
      rootAgentId: agent.id,
      status: "done",
      taskId: worker.id,
      turn: 1,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: { maxDepth: 3, maxChildren: 3, maxSteps: 4, maxTokens: 1000, maxOutputTokensPerCall: 1000 },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    } as AgenticRunView);
    const taskTalk = await ask("worker-run-stop", other, "Worker question");
    await flow.cancel(taskTalk.taskId, { by: "person" });
    await drain(flow);
    const woken = runs
      .continues()
      .filter((call) => call.runId === "worker-run-stop");
    expect(woken).toHaveLength(1);
    expect(woken[0].input?.prompt).toContain("The person stopped this agent.");
  });

  it("never waits for a person: each end is done with its reason in the wake", async () => {
    const asker = await newConversation("Person");
    const scenarios: Array<{
      label: string;
      prepare: () => Promise<string>;
      reason: string;
    }> = [
      {
        label: "failed start",
        prepare: async () => {
          runs.failStart = [new TaskError("No provider answers")];
          const asked = await flow.talk(
            { sessionId: asker.sessionId },
            { agentProfileId: agent.id, text: "Fail to start" }
          );
          await drain(flow);
          return asked.taskId;
        },
        reason: "No provider answers",
      },
      {
        label: "third failure",
        prepare: async () => {
          const asked = await ask(asker.sessionId, agent, "Fail three times");
          for (let attempt = 0; attempt < 3; attempt += 1) {
            const runId = runs.starts().find(
              (call) => call.request?.taskId === asked.taskId
            )?.runId ?? runs.views.values().next().value!.runId;
            const view = [...runs.views.values()].find(
              (entry) => entry.taskId === asked.taskId && entry.status === "running"
            );
            expect(view).toBeTruthy();
            runs.finish(view!.runId, { status: "error", error: "boom" });
            await drain(flow);
            void runId;
          }
          return asked.taskId;
        },
        reason: "Failed 3 times: boom",
      },
      {
        label: "cap",
        prepare: async () => {
          const asked = await ask(asker.sessionId, agent, "Cap me");
          await flow.stopped(asked.taskId, {
            kind: "task",
            limit: 1,
            used: 2,
          } as any);
          await drain(flow);
          return asked.taskId;
        },
        reason: "The agent failed:",
      },
      {
        label: "second cut",
        prepare: async () => {
          const fresh = await newConversation("Cut twice");
          const asked = await ask(fresh.sessionId, agent, "Cut twice");
          const call = [...runs.calls]
            .reverse()
            .find(
              (entry) =>
                (entry.request?.taskId ?? entry.input?.source?.taskId) ===
                asked.taskId
            )!;
          const runId = call.runId!;
          const view = runs.views.get(runId)!;
          runs.views.set(runId, {
            ...view,
            status: "cancelled",
          } as AgenticRunView);
          runs.active.delete(runId);
          while (stops.length) stops.pop()!();
          flow = initializeFlow();
          await flow.recover();
          await drain(flow);
          const after = runs.views.get(runId)!;
          runs.views.set(runId, {
            ...after,
            status: "cancelled",
          } as AgenticRunView);
          runs.active.delete(runId);
          while (stops.length) stops.pop()!();
          flow = initializeFlow();
          await flow.recover();
          await drain(flow);
          await agents.endTurn(fresh.sessionId);
          await drain(flow);
          return asked.taskId;
        },
        reason: "Stopped twice by a restart",
      },
      {
        label: "paused",
        prepare: async () => {
          const created = await unit.tasks.createTalk({
            title: "Paused talk",
            description: "Paused talk",
            agentProfileId: agent.id,
            requesterSessionId: asker.sessionId,
          });
          await profiles.pause(agent.id, "Resting");
          try {
            await (flow as any).next();
            await drain(flow);
          } finally {
            await profiles.resume(agent.id);
          }
          return created.id;
        },
        reason: "is paused",
      },
      {
        label: "empty answer",
        prepare: async () => {
          const asked = await ask(asker.sessionId, agent, "Say nothing");
          const call = [...runs.calls]
            .reverse()
            .find(
              (entry) =>
                (entry.request?.taskId ?? entry.input?.source?.taskId) ===
                asked.taskId
            )!;
          runs.finish(call.runId!, { status: "done", content: "" });
          await drain(flow);
          return asked.taskId;
        },
        reason: "it wrote nothing",
      },
    ];
    for (const scenario of scenarios) {
      const taskId = await scenario.prepare();
      const task = await unit.tasks.get(taskId);
      expect(task.status, scenario.label).toBe("done");
      expect(task.endedBy, scenario.label).toBe("failed");
      const thread = await unit.tasks.wholeThread(taskId);
      const report = thread.find((row) => row.id === `end-${taskId}`);
      expect(report?.text, scenario.label).toContain(scenario.reason);
      const blockedRows = (await unit.tasks.list({ kinds: ["talk"] })).filter(
        (entry) => entry.status === "blocked"
      );
      expect(blockedRows, scenario.label).toEqual([]);
      await agents.endTurn(asker.sessionId);
      await drain(flow);
    }
    await drain(flow);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === asker.sessionId && call.source?.kind === "consult"
    );
    expect(wakes.length).toBeGreaterThan(0);
    expect(wakes.map((call) => call.content).join("\n")).toContain(
      "it wrote nothing"
    );
  });

  it("who asked is gone: stop, archive and delete cancel its talks and wake nobody", async () => {
    const first = await newConversation("First");
    await agents.runTurn(first.sessionId, { content: "Working" });
    const dueTalk = await ask(first.sessionId, agent, "A question");
    const dueRun = runs.starts().find(
      (call) => call.request?.taskId === dueTalk.taskId
    )!.runId!;
    runs.finish(dueRun, { status: "done", content: "An answer" });
    await drain(flow);
    expect((await unit.tasks.get(dueTalk.taskId)).notice).toBe("due");
    const openTalk = await ask(first.sessionId, other, "Still working");
    await flow.conversationClosed(first.sessionId);
    await drain(flow);
    expect((await unit.tasks.get(dueTalk.taskId)).notice).toBe("sent");
    const stopped = await unit.tasks.get(openTalk.taskId);
    expect(stopped.status).toBe("cancelled");
    expect(stopped.endedBy).toBe("stopped");
    expect(stopped.notice).toBe("sent");
    await agents.endTurn(first.sessionId);
    await drain(flow);
    expect(
      agents.calls.filter(
        (call) =>
          call.sessionId === first.sessionId && call.source?.kind === "consult"
      )
    ).toHaveLength(0);

    const second = await newConversation("Second");
    const open = await ask(second.sessionId, agent, "Still working here");
    archived.add(second.sessionId);
    await bus.dispatch("session/change", {
      type: "removed",
      sessionId: second.sessionId,
    });
    await drain(flow);
    const archivedTask = await unit.tasks.get(open.taskId);
    expect(archivedTask.status).toBe("cancelled");
    expect(archivedTask.endedBy).toBe("stopped");
    expect(archivedTask.notice).toBe("sent");

    const third = await newConversation("Third");
    const deleted = await ask(third.sessionId, agent, "Deleted soon");
    await bus.dispatch("session/change", {
      type: "deleted",
      sessionId: third.sessionId,
    });
    await drain(flow);
    const deletedTask = await unit.tasks.get(deleted.taskId);
    expect(deletedTask.status).toBe("cancelled");
    expect(deletedTask.endedBy).toBe("stopped");
    expect(
      agents.calls.filter(
        (call) =>
          (call.sessionId === second.sessionId ||
            call.sessionId === third.sessionId) &&
          call.source?.kind === "consult"
      )
    ).toHaveLength(0);
  });

  it("an archived lead is woken with the end of a task, and its open talks are cancelled", async () => {
    const lead = await newConversation("Lead", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: agent.id,
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: lead.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    const card = await makeTask({
      title: "A card",
      status: "done",
      parentId: main.id,
      agentProfileId: agent.id,
      requesterSessionId: lead.sessionId,
    });
    await unit.tasks.settle(card.id, { status: "done", notice: "due" });
    const asked = await ask(lead.sessionId, other, "A talk");
    archived.add(lead.sessionId);
    await bus.dispatch("session/change", {
      type: "removed",
      sessionId: lead.sessionId,
    });
    await drain(flow);
    const talk = await unit.tasks.get(asked.taskId);
    expect(talk.status).toBe("cancelled");
    await flow.wake(lead.sessionId);
    await drain(flow);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === lead.sessionId && call.source?.kind === "task"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("A card");
    await agents.endTurn(lead.sessionId);
    await drain(flow);
  });

  it("a rewind cancels what the source asked, and moves its cards", async () => {
    const source = await newConversation("Source");
    const target = await newConversation("Target", {
      orchestration: { teamId: "team-1", worktrees: false },
      agentProfileId: agent.id,
    });
    const main = await makeTask({
      title: "Main",
      status: "in_progress",
      sessionId: target.sessionId,
      agentProfileId: agent.id,
      teamId: "team-1",
    });
    const card = await makeTask({
      title: "Moved card",
      status: "done",
      parentId: main.id,
      agentProfileId: agent.id,
      requesterSessionId: source.sessionId,
    });
    await unit.tasks.settle(card.id, { status: "done", notice: "due" });
    const asked = await ask(source.sessionId, agent, "Old question");
    await flow.moveRequester(source.sessionId, target.sessionId);
    await drain(flow);
    const talk = await unit.tasks.get(asked.taskId);
    expect(talk.status).toBe("cancelled");
    expect(talk.notice).toBe("sent");
    expect(talk.requesterSessionId).toBe(source.sessionId);
    const moved = await unit.tasks.get(card.id);
    expect(moved.requesterSessionId).toBe(target.sessionId);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === target.sessionId && call.source?.kind === "task"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("Moved card");
    expect(wakes[0].content).not.toContain("Old question");
    expect(
      agents.calls.filter((call) => call.sessionId === source.sessionId)
    ).toHaveLength(0);
    await agents.endTurn(target.sessionId);
    await drain(flow);
  });

  it("goes on once after a restart", async () => {
    const asker = await newConversation("Person");
    const asked = await ask(asker.sessionId, agent, "Cut question");
    const run = runs.starts().find(
      (call) => call.request?.taskId === asked.taskId
    )!.runId!;
    // The server stops in the middle of the run: the view is cancelled with no turn/end.
    const view = runs.views.get(run)!;
    runs.views.set(run, { ...view, status: "cancelled" } as AgenticRunView);
    runs.active.delete(run);
    // Simulate a restart: a new flow over the same stores.
    while (stops.length) stops.pop()!();
    flow = initializeFlow();
    await flow.recover();
    await drain(flow);
    const cut = runs
      .continues()
      .filter((call) => call.runId === run && call.input?.messageId?.startsWith?.("task-cut-"));
    expect(cut).toHaveLength(1);
    await flow.recover();
    await drain(flow);
    expect(
      runs
        .continues()
        .filter((call) => call.runId === run && call.input?.messageId?.startsWith?.("task-cut-"))
    ).toHaveLength(1);
    const running = await unit.tasks.get(asked.taskId);
    expect(running.status).toBe("in_progress");
  });

  it("without a provider and without a price", async () => {
    const asker = await newConversation("Person");
    runs.failStart = [new TaskError("No provider is configured")];
    const asked = await ask(asker.sessionId, agent, "No provider");
    const task = await unit.tasks.get(asked.taskId);
    expect(task.status).toBe("done");
    expect(task.endedBy).toBe("failed");
    const thread = await unit.tasks.wholeThread(task.id);
    const endText = thread.find((row) => row.id === `end-${task.id}`)?.text;
    expect(endText).toContain("The agent failed: It could not start:");
    expect(endText).toContain("No provider is configured");
    expect(endText?.endsWith(".")).toBe(true);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === asker.sessionId && call.source?.kind === "consult"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("No provider is configured");

    const priced = await newConversation("Priced");
    const answered = await ask(priced.sessionId, other, "Answer with no price");
    const run = runs.starts().find(
      (call) => call.request?.taskId === answered.taskId
    )!.runId!;
    runs.finish(run, { status: "done", content: "An answer with no price" });
    await drain(flow);
    const all = await unit.tasks.list({ kinds: TASK_KINDS });
    const rows = [
      {
        id: "r-no-price",
        provider: "mock",
        model: "mock-model",
        taskId: answered.taskId,
        sessionId: answered.taskId,
        agentId: other.id,
        inputTokens: 1,
        outputTokens: 1,
        totalCost: 3,
        currency: "USD",
        priceKnown: false,
        createdAt: Date.now(),
      },
    ] as CostRow[];
    const usage = orchestrationUsage({
      sessionId: priced.sessionId,
      rows,
      tasks: all,
      reports: new Map(),
    });
    expect(
      usage.rows.reduce((sum, group) => sum + group.totalCost, 0)
    ).toBe(3);
    expect(usage.rows.every((group) => group.priceKnown === false)).toBe(true);
    expect(usage.finished).toBe(0);
    expect(usage.tasks.map((entry) => entry.taskId)).not.toContain(
      answered.taskId
    );
    expect(usage.costPerFinished).toBeUndefined();
    expect((await unit.tasks.get(answered.taskId)).status).toBe("done");
  });

  it("an answer that arrives while who asked works waits for its turn", async () => {
    const asker = await newConversation("Person");
    await agents.runTurn(asker.sessionId, { content: "Working" });
    const asked = await ask(asker.sessionId, agent, "Wait for me");
    const run = runs.starts().find(
      (call) => call.request?.taskId === asked.taskId
    )!.runId!;
    runs.finish(run, { status: "done", content: "Ready answer" });
    await drain(flow);
    expect(
      agents.calls.filter(
        (call) => call.sessionId === asker.sessionId && call.source?.kind === "consult"
      )
    ).toHaveLength(0);
    expect((await unit.tasks.get(asked.taskId)).notice).toBe("due");
    await agents.endTurn(asker.sessionId);
    await drain(flow);
    const wakes = agents.calls.filter(
      (call) => call.sessionId === asker.sessionId && call.source?.kind === "consult"
    );
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("Ready answer");
  });
});
