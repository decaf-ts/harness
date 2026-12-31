import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { GoalService } from "../../../../src/backend/core/goal/GoalService";
import { GoalRoundDriverService } from "../../../../src/backend/core/goal/GoalRoundDriverService";
import type { SessionEvent } from "../../../../src/shared/session/models";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { TaskFlowDependencies } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskError } from "../../../../src/backend/core/task/errors";
import { countChain } from "../../../../src/backend/core/task/chain";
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
  active = new Set<string>();

  constructor(private readonly sessions: SessionLogService) {}

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, request });
    await this.sessions.createSession({
      sessionId: runId,
      title: request.label ?? "Work conversation",
      model: "mock-model",
      status: "active",
      origin: "agentic",
      agentProfileId: request.rootAgentId,
      ...(request.taskId ? { taskId: request.taskId } : {}),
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
      throw new Error(`Agentic run "${runId}" is busy`);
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
    await this.sessions.append(runId, "user/message", {
      id: input.messageId,
      role: "user",
      content: input.prompt,
      source: input.source,
    });
    this.active.add(runId);
    const next = {
      ...current,
      turn: current.turn + 1,
      status: "running",
      content: undefined,
      error: undefined,
    } as AgenticRunView;
    this.views.set(runId, next);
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

  runOfTask(taskId: string): string | undefined {
    return this.starts().find((call) => call.request?.taskId === taskId)?.runId;
  }
}

class FakeLoopAgents {
  calls: Array<{ sessionId: string; content: string; source?: unknown }> = [];

  constructor(
    private readonly sessions: SessionLogService,
    private readonly bus: EventBus
  ) {}

  async runTurn(
    sessionId: string,
    input: { content: string; id?: string; message?: Record<string, any> },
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
      source: message.source,
    });
    if (options.inputGuard) {
      const allowed = await options.inputGuard(message);
      if (!allowed) return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
    options.onInputCommitted?.();
    await this.bus
      .dispatch(SESSION_EVENT_CHANNEL, {
        type: "turn/end",
        sessionId,
        payload: { status: "done" },
      })
      .catch(() => undefined);
    return { cancelled: false, content: "", finishReason: "stop" };
  }
}

class FakeAgents {
  calls: Array<{ sessionId: string; content: string }> = [];

  constructor(
    private readonly sessions: SessionLogService,
    private readonly bus: EventBus
  ) {}

  async runTurn(
    sessionId: string,
    input: { content: string; id?: string; message?: Record<string, unknown> },
    options: { inputGuard?: (message: unknown) => boolean | Promise<boolean> } = {}
  ) {
    const message = input.message ?? {
      id: input.id,
      role: "user",
      content: input.content,
    };
    this.calls.push({ sessionId, content: input.content });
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
    release();
    await this.bus.dispatch(SESSION_LIVE_CHANNEL, { sessionId });
    return { cancelled: false };
  }
}

async function drain(service: TaskFlowService, rounds = 200): Promise<void> {
  let quiet = 0;
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    const queues = service as unknown as {
      taskQueues: Map<string, Promise<void>>;
      wakeQueues: Map<string, Promise<void>>;
      talkQueues: Map<string, Promise<void>>;
      chainQueues: Map<string, Promise<void>>;
      pairQueues: Map<string, Promise<void>>;
      choosing: Promise<void>;
    };
    await Promise.allSettled([
      ...queues.taskQueues.values(),
      ...queues.wakeQueues.values(),
      ...queues.talkQueues.values(),
      ...queues.chainQueues.values(),
      ...queues.pairQueues.values(),
      queues.choosing,
    ]);
    await new Promise((resolve) => setImmediate(resolve));
    if (
      queues.taskQueues.size === 0 &&
      queues.wakeQueues.size === 0 &&
      queues.chainQueues.size === 0 &&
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

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function waitFor<T>(
  read: () => T | Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = 4000
): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() - started > timeoutMs) {
      throw new Error("condition never held");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function chainTeam(ids: string[]): any {
  const under = (agentId: string): string[] => {
    const index = ids.indexOf(agentId);
    return index < 0 ? [] : ids.slice(index + 1);
  };
  const above = (agentId: string): string | undefined => {
    const index = ids.indexOf(agentId);
    return index > 0 ? ids[index - 1] : undefined;
  };
  return {
    teamId: "team-1",
    leadAgentId: ids[0],
    tasksAtOnce: 4,
    onFailureOf: () => "requester",
    under,
    above,
    members: () => [...ids],
  };
}

describe("the chain of a request", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let flow: TaskFlowService;
  let stops: Array<() => void>;
  let archived: Set<string>;
  let teamAgents: Array<{ id: string; name: string }>;
  let rules: any;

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
          rulesOf: async () => rules,
          defaults: () => ({ tasksAtOnce: 4 }),
          list: async () => [{ id: "team-1" }],
        } as any,
        archived: (sessionId: string) => archived.has(sessionId),
      })
    );
    return service;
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

  async function newConversation(
    title: string,
    extra: Record<string, any> = {}
  ) {
    return sessions.createSession({
      title,
      model: "mock-model",
      status: "active",
      ...extra,
    });
  }

  async function appendMessage(
    sessionId: string,
    id: string,
    kind?: string,
    content = "go"
  ) {
    await sessions.append(sessionId, "user/message", {
      id,
      role: "user",
      content,
      ...(kind ? { source: { kind } } : {}),
    });
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-chain");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    bus = Service.get<EventBus>("harness-event-bus");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    archived = new Set();
    teamAgents = [];
    for (const name of ["One", "Two", "Three", "Four", "Five", "Six"]) {
      teamAgents.push(await newAgent(`Agent ${name}`));
    }
    rules = chainTeam(teamAgents.map((agent) => agent.id));
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions, bus);
    stops = [];
    flow = initializeFlow();
    flow.configure({
      ...flow.settings(),
      chainDepth: 4,
      chainRequests: 24,
      chainTurns: 48,
      chainTotal: 300,
      chainFailures: 5,
    });
  });

  afterEach(async () => {
    while (stops.length) stops.pop()!();
    await unit.dispose();
  });

  it("who begins a chain", async () => {
    const main = await newConversation("Main", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    expect(await flow.chainOf(main.sessionId)).toEqual({
      chain: `${main.sessionId}:start`,
      depth: 0,
    });
    await appendMessage(main.sessionId, "m-schedule", "schedule");
    expect(await flow.chainOf(main.sessionId)).toEqual({
      chain: `${main.sessionId}:m-schedule`,
      depth: 0,
    });
    await appendMessage(main.sessionId, "m-wake", "task");
    await appendMessage(main.sessionId, "m-goal", "goal");
    await appendMessage(main.sessionId, "m-resume", "session-auto-resume");
    await appendMessage(main.sessionId, "m-webhook", "webhook");
    expect(await flow.chainOf(main.sessionId)).toEqual({
      chain: `${main.sessionId}:m-webhook`,
      depth: 0,
    });
    await appendMessage(main.sessionId, "m-task", "task");
    await appendMessage(main.sessionId, "m-consult", "consult");
    expect(await flow.chainOf(main.sessionId)).toEqual({
      chain: `${main.sessionId}:m-webhook`,
      depth: 0,
    });

    const asked = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "Ask about it" }
    );
    await drain(flow);
    const talk = await unit.tasks.get(asked.taskId);
    expect(talk.chain).toBe(`${main.sessionId}:m-webhook`);
    expect(talk.chainDepth).toBe(1);

    const afterPerson = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(afterPerson.sessionId, "m-person", "user");
    const second = await flow.talk(
      { sessionId: afterPerson.sessionId },
      { agentProfileId: teamAgents[1].id, text: "Ask again" }
    );
    await drain(flow);
    const personTalk = await unit.tasks.get(second.taskId);
    expect(personTalk.chain).toBe(`${afterPerson.sessionId}:m-person`);
    expect(personTalk.chainDepth).toBe(1);

    const work = runs.runOfTask(second.taskId)!;
    const runSession = await sessions.getSession(work);
    await appendMessage(work, "wake-in-work", "task");
    expect(await flow.chainOf(runSession.sessionId)).toEqual({
      chain: `${afterPerson.sessionId}:m-person`,
      depth: 1,
    });
    const nested = await flow.talk(
      { sessionId: work },
      { agentProfileId: teamAgents[2].id, text: "Ask deeper" }
    );
    await drain(flow);
    const nestedTalk = await unit.tasks.get(nested.taskId);
    expect(nestedTalk.chain).toBe(`${afterPerson.sessionId}:m-person`);
    expect(nestedTalk.chainDepth).toBe(2);
  });

  it("two agents that answer each other for ever are stopped", async () => {
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 3,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(main.sessionId, "m-1", "user");
    const first = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "start" }
    );
    await drain(flow);
    const asked = [first.taskId];
    let refusal = "";
    for (let depth = 1; depth <= 4; depth += 1) {
      const runId = runs.runOfTask(asked[asked.length - 1])!;
      try {
        const next = await flow.talk(
          { sessionId: runId },
          { agentProfileId: teamAgents[depth + 1].id, text: "next" }
        );
        await drain(flow);
        asked.push(next.taskId);
        runs.finish(runId, { status: "done", content: "asked" });
        await drain(flow);
      } catch (error: unknown) {
        refusal = (error as Error).message;
        let content = refusal;
        runs.finish(runId, { status: "done", content });
        await drain(flow);
        for (let turn = 0; turn < 10; turn += 1) {
          const continues = runs
            .continues()
            .filter((call) => runs.active.has(call.runId!));
          if (!continues.length) break;
          const call = continues[continues.length - 1];
          content = String(call.input?.prompt ?? content);
          runs.finish(call.runId!, { status: "done", content });
          await drain(flow);
        }
        break;
      }
    }
    expect(asked).toHaveLength(3);
    expect(refusal).toContain(
      "You and the agents below made 3 requests and finished no task. Give the person what you have and ask whether to go on."
    );
    const talks = await unit.tasks.list({
      kinds: ["talk"],
    });
    expect(talks).toHaveLength(3);
    const last = agents.calls.filter((call) => call.sessionId === main.sessionId);
    expect(last.length).toBeGreaterThan(0);
    expect(last[last.length - 1].content).toContain(refusal);
  });

  it("two requests at once do not pass the limit", async () => {
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 2,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(main.sessionId, "m-1", "user");
    const talk = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "first" }
    );
    await drain(flow);
    const work = runs.runOfTask(talk.taskId)!;
    const results = await Promise.allSettled([
      flow.talk(
        { sessionId: main.sessionId },
        { agentProfileId: teamAgents[1].id, text: "parallel one" }
      ),
      flow.talk(
        { sessionId: work },
        { agentProfileId: teamAgents[2].id, text: "parallel two" }
      ),
    ]);
    await drain(flow);
    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter((entry) => entry.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String((rejected[0] as PromiseRejectedResult).reason.message)).toContain(
      "made 2 requests"
    );
    const talks = await unit.tasks.list({ kinds: ["talk"] });
    expect(talks).toHaveLength(2);
  });

  it("counts the same after a restart", async () => {
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 2,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(main.sessionId, "m-1", "user");
    const first = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "first" }
    );
    await drain(flow);
    await unit.tasks.say({
      taskId: first.taskId,
      kind: "report",
      author: teamAgents[1].id,
      text: "answer one",
    });
    const second = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "second" }
    );
    await drain(flow);
    const chain = `${main.sessionId}:m-1`;
    const before = countChain(
      await unit.tasks.list({ chain, kinds: ["work", "code", "consult", "talk", "list"] }),
      await unit.tasks.reportsOf(
        (await unit.tasks.list({ chain, kinds: ["work", "code", "consult", "talk", "list"] })).map(
          (task) => task.id
        )
      )
    );
    stops.pop()!();
    flow = initializeFlow();
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 2,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    expect((await flow.chainOf(main.sessionId)).chain).toBe(chain);
    const after = countChain(
      await unit.tasks.list({ chain, kinds: ["work", "code", "consult", "talk", "list"] }),
      await unit.tasks.reportsOf(
        (await unit.tasks.list({ chain, kinds: ["work", "code", "consult", "talk", "list"] })).map(
          (task) => task.id
        )
      )
    );
    expect(after).toEqual(before);
    expect(after.requests).toBe(2);
    expect(after.turns).toBe(1);
    const refused = await rejection(
      flow.talk(
        { sessionId: main.sessionId },
        { agentProfileId: teamAgents[1].id, text: "third" }
      )
    );
    expect(refused.message).toContain(
      "You and the agents below made 2 requests and finished no task. Give the person what you have and ask whether to go on."
    );
    expect((await unit.tasks.get(second.taskId)).chain).toBe(chain);
  });

  it("a new message of the person lets it go on", async () => {
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 1,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(main.sessionId, "m-1", "user");
    const first = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "first" }
    );
    await drain(flow);
    const refused = await rejection(
      flow.talk(
        { sessionId: main.sessionId },
        { agentProfileId: teamAgents[1].id, text: "second" }
      )
    );
    expect(refused.message).toContain("made 1 requests");
    await appendMessage(main.sessionId, "m-2", "user");
    const allowed = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "second" }
    );
    await drain(flow);
    expect((await unit.tasks.get(first.taskId)).chain).toBe(
      `${main.sessionId}:m-1`
    );
    const next = await unit.tasks.get(allowed.taskId);
    expect(next.chain).toBe(`${main.sessionId}:m-2`);
    expect(next.chainDepth).toBe(1);
  });

  it("a goal and a restart go on in the same chain", async () => {
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(main.sessionId, "m-person", "user");
    const chain = `${main.sessionId}:m-person`;
    await appendMessage(main.sessionId, "m-goal", "goal");
    await appendMessage(main.sessionId, "m-resume", "session-auto-resume");
    expect(await flow.chainOf(main.sessionId)).toEqual({ chain, depth: 0 });
    const talk = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "first" }
    );
    await drain(flow);
    const work = runs.runOfTask(talk.taskId)!;
    await appendMessage(work, "m-goal-work", "goal");
    await appendMessage(work, "m-resume-work", "session-auto-resume");
    expect(await flow.chainOf(work)).toEqual({ chain, depth: 1 });
    const next = await flow.talk(
      { sessionId: work },
      { agentProfileId: teamAgents[2].id, text: "next" }
    );
    await drain(flow);
    const stored = await unit.tasks.get(next.taskId);
    expect(stored.chain).toBe(chain);
    expect(stored.chainDepth).toBe(2);
    stops.pop()!();
    flow = initializeFlow();
    expect(await flow.chainOf(work)).toEqual({ chain, depth: 1 });
    expect((await flow.chainOf(main.sessionId)).chain).toBe(chain);
  });

  it("a notice sent and a folder removed are no progress", async () => {
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await profiles.update(teamAgents[0].id, { askCode: true });
    await appendMessage(main.sessionId, "m-1", "user");
    const chain = `${main.sessionId}:m-1`;
    const asked = await flow.askCode(
      { sessionId: main.sessionId },
      { title: "Card that fades", description: "Do the code" }
    );
    await drain(flow);
    await unit.tasks.settle(asked.taskId, { status: "in_progress" });
    await unit.tasks.settle(asked.taskId, { status: "in_review" });
    const done = await unit.tasks.settle(asked.taskId, { status: "done" });
    expect(done.doneAt).toBeDefined();
    const doneAt = done.doneAt!;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const talk = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "after done" }
    );
    await drain(flow);
    expect((await unit.tasks.get(talk.taskId)).createdAt).toBeGreaterThanOrEqual(
      doneAt
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    const noticed = await unit.tasks.settle(asked.taskId, { notice: "sent" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const moved = await unit.tasks.settle(asked.taskId, {
      folderKept: "folder",
    });
    expect(noticed.doneAt).toBe(doneAt);
    expect(moved.doneAt).toBe(doneAt);
    expect(moved.updatedAt).toBeGreaterThan(doneAt);
    const tasks = await unit.tasks.list({
      chain,
      kinds: ["work", "code", "consult", "talk", "list"],
    });
    const reports = await unit.tasks.reportsOf(tasks.map((task) => task.id));
    const count = countChain(tasks, reports);
    expect(count.requests).toBe(1);
  });

  it("code asked by an agent counts its depth, is refused after the failures of talks, and puts the counts at zero when it is merged", async () => {
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 100,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    await profiles.update(teamAgents[0].id, { askCode: true });
    await profiles.update(teamAgents[1].id, { askCode: true });
    const main = await newConversation("Person", {
      agentProfileId: teamAgents[0].id,
      agentMain: true,
    });
    await appendMessage(main.sessionId, "m-1", "user");
    const chain = `${main.sessionId}:m-1`;
    const own = await flow.askCode(
      { sessionId: main.sessionId },
      { title: "Own card", description: "Do it", agentProfileId: teamAgents[1].id }
    );
    await drain(flow);
    const ownRow = await unit.tasks.get(own.taskId);
    expect(ownRow.chain).toBe(chain);
    expect(ownRow.chainDepth).toBe(1);

    const talk = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "ask deeper" }
    );
    await drain(flow);
    const work = runs.runOfTask(talk.taskId)!;
    const deeper = await flow.askCode(
      { sessionId: work },
      { title: "Deeper card", description: "Do it", agentProfileId: teamAgents[2].id }
    );
    await drain(flow);
    const deeperRow = await unit.tasks.get(deeper.taskId);
    expect(deeperRow.chain).toBe(chain);
    expect(deeperRow.chainDepth).toBe(2);
    const self = await flow.askCode(
      { sessionId: work },
      { title: "Self card", description: "Do it" }
    );
    await drain(flow);
    const selfRow = await unit.tasks.get(self.taskId);
    expect(selfRow.chain).toBe(chain);
    expect(selfRow.chainDepth).toBe(1);

    await profiles.update(teamAgents[3].id, { askCode: true });
    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 100,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 1,
    });
    await appendMessage(main.sessionId, "m-fail", "user");
    const failing = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "fail" }
    );
    await drain(flow);
    const failRun = runs.runOfTask(failing.taskId)!;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      runs.finish(failRun, { status: "error", error: "boom" });
      await drain(flow);
    }
    const failedRow = await unit.tasks.get(failing.taskId);
    expect(failedRow.endedBy).toBe("failed");
    const refused = await rejection(
      flow.askCode(
        { sessionId: main.sessionId },
        { title: "After failures", description: "Do it", agentProfileId: teamAgents[3].id }
      )
    );
    expect(refused.message).toContain(
      "The last 1 requests failed. Tell the person what failed and ask how to go on."
    );

    flow.configure({
      ...flow.settings(),
      chainDepth: 10,
      chainRequests: 1,
      chainTurns: 100,
      chainTotal: 1_000,
      chainFailures: 50,
    });
    await profiles.update(teamAgents[0].id, { askCode: false });
    await appendMessage(main.sessionId, "m-merged", "user");
    const mergedChain = `${main.sessionId}:m-merged`;
    const beforeDone = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "before merge" }
    );
    await drain(flow);
    expect((await unit.tasks.get(beforeDone.taskId)).chain).toBe(mergedChain);
    const blockedTalk = await rejection(
      flow.talk(
        { sessionId: main.sessionId },
        { agentProfileId: teamAgents[1].id, text: "at limit" }
      )
    );
    expect(blockedTalk.message).toContain("made 1 requests");
    await profiles.update(teamAgents[0].id, { askCode: true });
    const card = await flow.askCode(
      { sessionId: main.sessionId },
      { title: "Card to merge", description: "Do it", agentProfileId: teamAgents[3].id }
    );
    await drain(flow);
    await unit.tasks.settle(card.taskId, { status: "in_progress" });
    await unit.tasks.settle(card.taskId, { status: "in_review" });
    const merged = await unit.tasks.settle(card.taskId, { status: "done" });
    expect(merged.doneAt).toBeDefined();
    const afterMerge = await flow.talk(
      { sessionId: main.sessionId },
      { agentProfileId: teamAgents[1].id, text: "after merge" }
    );
    await drain(flow);
    const next = await unit.tasks.get(afterMerge.taskId);
    expect(next.chain).toBe(mergedChain);
    expect(next.chainDepth).toBe(1);
    const tasks = await unit.tasks.list({
      chain: mergedChain,
      kinds: ["work", "code", "consult", "talk", "list"],
    });
    const reports = await unit.tasks.reportsOf(tasks.map((task) => task.id));
    expect(countChain(tasks, reports).requests).toBe(1);
  });

  it("a plan is refused only by the turns in all", async () => {
    flow.configure({
      ...flow.settings(),
      chainDepth: 1,
      chainRequests: 1,
      chainTurns: 1,
      chainTotal: 2,
      chainFailures: 1,
    });
    const lead = await newConversation("Lead", {
      agentProfileId: teamAgents[0].id,
      orchestration: { teamId: "team-1", worktrees: false },
    });
    await appendMessage(lead.sessionId, "m-1", "user");
    const talk = await flow.talk(
      { sessionId: lead.sessionId },
      { agentProfileId: teamAgents[1].id, text: "ask" }
    );
    await drain(flow);
    for (const id of ["r-1", "r-2"]) {
      await unit.tasks.say({
        id,
        taskId: talk.taskId,
        kind: "report",
        author: teamAgents[1].id,
        text: "answer",
      });
    }
    const refused = await rejection(
      flow.plan(
        { sessionId: lead.sessionId },
        {
          main: { title: "Main request", description: "The main work" },
          tasks: [
            {
              key: "a",
              title: "First task",
              description: "Do first",
              agent: "agent-two",
            },
          ],
        }
      )
    );
    expect(refused.message).toContain(
      "This request already took 2 turns, the most it may take. Give the person what you have and ask whether to go on."
    );
    flow.configure({
      ...flow.settings(),
      chainDepth: 1,
      chainRequests: 1,
      chainTurns: 1,
      chainTotal: 100,
      chainFailures: 1,
    });
    const accepted = await flow.plan(
      { sessionId: lead.sessionId },
      {
        main: { title: "Main request", description: "The main work" },
        tasks: [
          {
            key: "a",
            title: "First task",
            description: "Do first",
            agent: "agent-two",
          },
        ],
      }
    );
    expect(accepted.tasks).toHaveLength(1);
    const stored = await unit.tasks.get(accepted.tasks[0].id);
    expect(stored.chain).toBe(`${lead.sessionId}:m-1`);
    expect(stored.chainDepth).toBe(0);
  });
});

describe("a goal waits for who it asked", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let runs: FakeRuns;
  let loopAgents: FakeLoopAgents;
  let goals: GoalService;
  let driver: GoalRoundDriverService;
  let flow: TaskFlowService;
  let stops: Array<() => void>;
  let first: { id: string; name: string };
  let second: { id: string; name: string };
  let root: string;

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

  function goalRounds(events: SessionEvent[]): number {
    return events.filter(
      (event) =>
        event.type === "user/message" &&
        (event.payload as Record<string, any>)?.source?.kind === "goal"
    ).length;
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-chain-goal");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    bus = Service.get<EventBus>("harness-event-bus");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    first = await newAgent("Goal Agent One");
    second = await newAgent("Goal Agent Two");
    await profiles.update(first.id, { askCode: true });
    runs = new FakeRuns(sessions);
    loopAgents = new FakeLoopAgents(sessions, bus);
    stops = [];
    flow = new TaskFlowService();
    stops.push(
      flow.initialize({
        tasks: unit.tasks,
        runs: runs as unknown as TaskFlowDependencies["runs"],
        profiles,
        sessions,
        agents: loopAgents as unknown as TaskFlowDependencies["agents"],
        bus,
        permissions: { approveAgentStart: async () => undefined } as any,
        hierarchies: {
          rulesOf: async () => chainTeam([first.id, second.id]),
          defaults: () => ({ tasksAtOnce: 4 }),
          list: async () => [{ id: "team-1" }],
        } as any,
        archived: () => false,
      })
    );
    flow.configure({
      ...flow.settings(),
      chainDepth: 4,
      chainRequests: 24,
      chainTurns: 48,
      chainTotal: 300,
      chainFailures: 5,
    });
    goals = new GoalService();
    stops.push(goals.initialize({ sessions, bus }));
    driver = new GoalRoundDriverService();
    stops.push(
      driver.initialize({
        goals,
        agents: loopAgents as any,
        sessions,
        bus,
        isArchived: () => false,
        waitsForAgents: (sessionId) => flow.waitsForAgents(sessionId),
      })
    );
    const created = await sessions.createSession({
      title: "Person goal",
      model: "mock-model",
      status: "active",
      agentProfileId: first.id,
      agentMain: true,
    });
    root = created.sessionId;
    await sessions.append(root, "user/message", {
      id: "m-1",
      role: "user",
      content: "go",
    });
  });

  afterEach(async () => {
    while (stops.length) stops.pop()!();
    await unit.dispose();
  });

  it("a goal opens no round while an agent it asked works, and opens one after the wake", async () => {
    const asked = await flow.talk(
      { sessionId: root },
      { agentProfileId: second.id, text: "do it" }
    );
    await drain(flow);
    await goals.create(root, { objective: "go on", maxGoalRounds: 1 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(goalRounds(await sessions.history(root))).toBe(0);

    const runId = runs.runOfTask(asked.taskId)!;
    runs.finish(runId, { status: "done", content: "The answer is ready" });
    await drain(flow);
    const events = await waitFor(
      () => sessions.history(root),
      (history) => goalRounds(history) === 1,
      4000
    );
    expect(goalRounds(events)).toBe(1);
    const wake = loopAgents.calls.find(
      (call) =>
        call.sessionId === root &&
        (call.source as { kind?: string } | undefined)?.kind === "consult"
    );
    expect(wake?.content).toContain("The answer is ready");
    const round = loopAgents.calls.find(
      (call) =>
        call.sessionId === root &&
        (call.source as { kind?: string } | undefined)?.kind === "goal"
    );
    expect(round).toBeDefined();
  });

  it("opens a round after the only talk is cancelled by the person, with no wake", async () => {
    const asked = await flow.talk(
      { sessionId: root },
      { agentProfileId: second.id, text: "do it" }
    );
    await drain(flow);
    await goals.create(root, { objective: "go on", maxGoalRounds: 1 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(goalRounds(await sessions.history(root))).toBe(0);
    const before = loopAgents.calls.length;
    await flow.cancel(asked.taskId, { by: "person" });
    await drain(flow);
    const events = await waitFor(
      () => sessions.history(root),
      (history) => goalRounds(history) === 1,
      4000
    );
    expect(goalRounds(events)).toBe(1);
    const after = loopAgents.calls.slice(before);
    expect(
      after.every(
        (call) =>
          (call.source as { kind?: string } | undefined)?.kind === "goal"
      )
    ).toBe(true);
  });

  it("opens a round after a card begins to wait for the person, with no wake", async () => {
    const card = await flow.askCode(
      { sessionId: root },
      { title: "A card", description: "Do the code", agentProfileId: second.id }
    );
    await drain(flow);
    await goals.create(root, { objective: "go on", maxGoalRounds: 1 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(goalRounds(await sessions.history(root))).toBe(0);
    const before = loopAgents.calls.length;
    await flow.stopped(card.taskId, {
      cap: "task",
      name: "A card",
      spent: 2,
      limit: 1,
      unit: "tokens",
      priceUnknown: false,
      ask: false,
    });
    await drain(flow);
    const events = await waitFor(
      () => sessions.history(root),
      (history) => goalRounds(history) === 1,
      4000
    );
    expect(goalRounds(events)).toBe(1);
    const after = loopAgents.calls.slice(before);
    expect(
      after.every(
        (call) =>
          (call.source as { kind?: string } | undefined)?.kind === "goal"
      )
    ).toBe(true);
  });
});
