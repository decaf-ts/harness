import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import {
  TaskError,
  TaskTransitionError,
} from "../../../../src/backend/core/task/errors";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<any> {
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

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: SessionLogService) {}

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, taskId: request.taskId, request });
    await this.sessions.createSession({
      sessionId: runId,
      title: `Run ${runId}`,
      model: "mock-model",
      agentProfileId: request.rootAgentId,
      ...(request.taskId ? { taskId: request.taskId } : {}),
      ...(request.parentSessionId
        ? { parentSessionId: request.parentSessionId, origin: "agentic" }
        : {}),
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

  async continueRun(runId: string, input: Record<string, any>) {
    const current = this.views.get(runId)!;
    this.calls.push({
      kind: "continue",
      runId,
      taskId: current.taskId,
      input,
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
    const current = this.views.get(runId)!;
    const view = { ...current, ...patch } as AgenticRunView;
    this.views.set(runId, view);
    for (const listener of [...this.listeners]) listener(view);
    return view;
  }

  starts(): RunCall[] {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues(runId?: string): RunCall[] {
    return this.calls.filter(
      (call) =>
        call.kind === "continue" && (runId === undefined || call.runId === runId)
    );
  }
}

interface AgentCall {
  sessionId: string;
  content: string;
  id?: string;
  source?: Record<string, any>;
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
    input:
      | string
      | {
          content: string;
          id?: string;
          message?: Record<string, any>;
        },
    options: {
      onInputCommitted?: () => void;
      inputGuard?: (message: unknown) => boolean | Promise<boolean>;
    } = {}
  ) {
    const content = typeof input === "string" ? input : input.content;
    const id = typeof input === "string" ? undefined : input.id;
    const message =
      typeof input === "string"
        ? { id: id ?? `user-${this.calls.length}`, role: "user", content }
        : input.message ?? { id, role: "user", content };
    this.calls.push({
      sessionId,
      content,
      id,
      source: message.source,
    });
    if (options.inputGuard) {
      const allowed = await options.inputGuard(message);
      if (!allowed) return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
    const release = this.sessions.beginTurn(
      sessionId,
      new AbortController(),
      id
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

  forSession(sessionId: string): AgentCall[] {
    return this.calls.filter((call) => call.sessionId === sessionId);
  }
}

async function drain(service: TaskFlowService, rounds = 120): Promise<void> {
  let quiet = 0;
  for (let round = 0; round < rounds; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    const queues = service as unknown as {
      taskQueues: Map<string, Promise<void>>;
      wakeQueues: Map<string, Promise<void>>;
      choosing: Promise<void>;
    };
    await Promise.allSettled([
      ...queues.taskQueues.values(),
      ...queues.wakeQueues.values(),
      queues.choosing,
    ]);
    await new Promise((resolve) => setImmediate(resolve));
    if (queues.taskQueues.size === 0 && queues.wakeQueues.size === 0) {
      quiet += 1;
      if (quiet >= 3) return;
    } else {
      quiet = 0;
    }
  }
  throw new Error("the flow never settled");
}

describe("TaskFlowService questions over RAM", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let stops: Array<() => void>;
  let lead: any;
  let worker: any;
  let workerTwo: any;
  let teamId: string;
  let workspaceId: string;

  async function newProfile(name: string) {
    return profiles.create({
      name,
      description: `${name} description`,
      persona: `You are ${name}.`,
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
  }

  async function leadSessionFor(team = teamId) {
    return sessions.createSession({
      title: "Lead conversation",
      model: "mock-model",
      workspaceId,
      agentProfileId: lead.id,
      orchestration: { teamId: team, worktrees: true },
      status: "active",
    });
  }

  async function plan(
    sessionId: string,
    tasks: Array<Record<string, any>>,
    mainTitle = "Main request"
  ) {
    const answer = await flow.plan(
      { sessionId },
      {
        main: { title: mainTitle, description: "The request" },
        tasks: tasks.map((task, index) => ({
          key: task.key ?? `t${index + 1}`,
          title: task.title,
          description: task.description ?? "Do it",
          agent: task.agent ?? "worker-one",
          ...task,
        })),
      }
    );
    await drain(flow);
    return answer;
  }

  async function createWorkerTask(
    options: {
      team?: boolean;
      agent?: any;
      requesterSessionId?: string;
      title?: string;
      parentId?: string;
    } = {}
  ): Promise<TaskView> {
    const agent = options.agent ?? worker;
    const created = await unit.tasks.create({
      title: options.title ?? "Task",
      description: "Do it",
      status: "todo",
      kind: "work",
      workspaceId,
      agentProfileId: agent.id,
      ...(options.team ? { teamId } : {}),
      ...(options.parentId ? { parentId: options.parentId } : {}),
    } as any);
    if (options.requesterSessionId) {
      await unit.tasks.settle(created.id, {
        requesterSessionId: options.requesterSessionId,
      } as any);
    }
    await flow.start(created.id, { by: "person" });
    await drain(flow);
    const task = await unit.tasks.get(created.id);
    expect(task.runId, "a run started").toBeTruthy();
    return task;
  }

  /** Keeps the task of an agent in progress with its run ended and no holder, through an open child. */
  async function restTask(task: TaskView) {
    await unit.tasks.create({
      title: "Open child",
      description: "Keeps the parent resting",
      status: "todo",
      kind: "work",
      parentId: task.id,
      teamId,
      workspaceId,
      agentProfileId: task.agentProfileId,
    } as any);
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    const rested = await unit.tasks.get(task.id);
    expect(rested.status).toBe("in_progress");
    expect(rested.holder).toBeUndefined();
    return rested;
  }

  async function questionRow(taskId: string, rowId: string) {
    const thread = await unit.tasks.wholeThread(taskId);
    const row = thread.find((entry) => entry.id === rowId);
    expect(row, `row ${rowId} in the thread`).toBeTruthy();
    return row!;
  }

  const OPTIONS = [
    { label: "A", consequence: "fast" },
    { label: "B", consequence: "safe" },
  ];

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-question");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    bus = Service.get<EventBus>("harness-event-bus");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    lead = await newProfile("Lead Agent");
    worker = await newProfile("Worker One");
    workerTwo = await newProfile("Worker Two");
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    const created = await hierarchies.create({
      name: "Team Alpha",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        { agentProfileId: workerTwo.id, parentAgentProfileId: lead.id },
      ],
    });
    teamId = created.id;
    workspaceId = await unit.newWorkspace("Question workspace");
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions, bus);
    stops = [];
    flow = new TaskFlowService();
    stops.push(
      flow.initialize({
        tasks: unit.tasks,
        runs: runs as any,
        profiles,
        sessions,
        hierarchies,
        permissions: { approveAgentStart: async () => undefined },
        agents: agents as any,
        bus,
      })
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    while (stops.length) stops.pop()!();
    await unit.dispose();
  });

  it("a question keeps the agent, goes to review and makes no card", async () => {
    const task = await createWorkerTask({ title: "Solo task" });
    const holder = task.holder;
    expect(holder).toBeTruthy();
    const before = (await unit.tasks.list({})).length;
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      recommendation: "B",
    });
    await drain(flow);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBe(holder);
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Which mode?",
      messageId: asked.asked,
    });
    expect((await unit.tasks.list({})).length).toBe(before);
    const row = await questionRow(task.id, asked.asked);
    expect(row.kind).toBe("question");
    expect(row.text).toBe("Which mode?");
    expect(row.question).toEqual({
      to: "person",
      options: [
        { label: "A", consequence: "fast" },
        { label: "B", consequence: "safe" },
      ],
      recommendation: "B",
    });
  });

  it("the answer wakes the same conversation once, and a second answer gets 409", async () => {
    const task = await createWorkerTask({ title: "Answer task", team: true });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      recommendation: "B",
    });
    runs.finish(task.runId!, {
      status: "done",
      content: "STATUS: QUESTION - which mode?",
    });
    await drain(flow);
    const answered = await flow.answer(task.id, asked.asked, {
      option: "B",
      by: "person",
    });
    await drain(flow);
    expect(answered).toEqual({ answered: true });
    const continues = runs.continues(task.runId!);
    expect(continues).toHaveLength(1);
    expect(continues[0].input?.prompt).toContain(
      'Answer to your question "Which mode?": B'
    );
    expect(continues[0].input?.messageId).toMatch(/^task-message-/);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.waiting).toBeFalsy();
    const again = await rejection(
      flow.answer(task.id, asked.asked, { option: "A", by: "person" })
    );
    expect(again).toBeInstanceOf(TaskTransitionError);
    expect(again.code).toBe(409);
    expect(runs.continues(task.runId!)).toHaveLength(1);
  });

  it("a question to an agent wakes it, and only it or the person may answer", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "Worker two task", agent: "worker-two" },
    ]);
    const target = await unit.tasks.get(answer.tasks[0].id);
    await restTask(target);
    const asked = await flow.ask(session.sessionId, {
      question: "Which data source?",
      options: OPTIONS,
      recommendation: "B",
      to: "worker-two",
    });
    await drain(flow);
    expect(asked.to).toBe(workerTwo.id);
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_review");
    expect(main.waiting?.on).toBe("agent");
    expect(main.waiting?.who).toBe(workerTwo.id);
    expect(main.waiting?.messageId).toBe(asked.asked);
    const continues = runs.continues(target.runId!);
    expect(continues).toHaveLength(1);
    expect(continues[0].input?.messageId).toBe(`${asked.asked}-asked`);
    expect(continues[0].input?.prompt).toContain(
      `The agent of "Main request" asks (question ${asked.asked}): Which data source?`
    );
    expect(continues[0].input?.prompt).toContain("A");
    expect(continues[0].input?.prompt).toContain("B");
    expect(continues[0].input?.prompt).toContain("Answer with task_answer.");
    const refused = await rejection(
      flow.answer(main.id, asked.asked, { option: "B", by: worker.id })
    );
    expect((refused as TaskTransitionError).code).toBe(409);
    expect(runs.continues(target.runId!)).toHaveLength(1);
  });

  it("the setting refuses an agent that is not under it, and lets who gave the work", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "First worker task", agent: "worker-one" },
      { title: "Second worker task", agent: "worker-two" },
      { title: "Third worker task", agent: "worker-one" },
    ]);
    const first = await unit.tasks.get(answer.tasks[0].id);
    const third = await unit.tasks.get(answer.tasks[2].id);
    const refused = await rejection(
      flow.ask(first.sessionId!, {
        question: "Can you help?",
        options: OPTIONS,
        to: "worker-two",
      })
    );
    expect(refused).toBeInstanceOf(TaskError);
    expect(refused.code).toBe(400);
    expect(refused.message).toContain("You may ask:");
    expect(refused.message).not.toContain("worker-two");
    const requester = await flow.ask(first.sessionId!, {
      question: "May I use the cache?",
      options: OPTIONS,
    });
    expect(requester.to).toBe(lead.id);
    flow.configure({ ...flow.settings(), talk: "team" });
    const allowed = await flow.ask(third.sessionId!, {
      question: "Can you help?",
      options: OPTIONS,
      to: "worker-two",
    });
    expect(allowed.to).toBe(workerTwo.id);
    expect((await questionRow(third.id, allowed.asked)).question?.to).toBe(
      workerTwo.id
    );
  });

  it("other tasks go on", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { key: "ask", title: "Asking task", agent: "worker-one" },
      { key: "free", title: "Independent task", agent: "worker-two" },
      {
        key: "after",
        title: "After task",
        agent: "worker-one",
        needs: ["free"],
      },
    ]);
    expect(runs.starts()).toHaveLength(2);
    const asking = await unit.tasks.get(answer.tasks[0].id);
    const independent = await unit.tasks.get(answer.tasks[1].id);
    await flow.ask(asking.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    await drain(flow);
    expect((await unit.tasks.get(asking.id)).status).toBe("in_review");
    runs.finish(independent.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect((await unit.tasks.get(independent.id)).status).toBe("done");
    expect(runs.starts()).toHaveLength(3);
    expect((await unit.tasks.get(asking.id)).status).toBe("in_review");
    expect((await unit.tasks.get(answer.tasks[2].id)).status).toBe(
      "in_progress"
    );
  });

  it("after its time the recommendation is followed, also when the server was off at that time", async () => {
    const task = await createWorkerTask({ title: "Timed task" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      recommendation: "B",
      followAfterMinutes: 5,
    });
    await drain(flow);
    expect((await questionRow(task.id, asked.asked)).question?.answer).toBeUndefined();
    runs.finish(task.runId!, {
      status: "done",
      content: "STATUS: QUESTION - which mode?",
    });
    await drain(flow);
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    await drain(flow);
    expect((await questionRow(task.id, asked.asked)).question?.answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    await drain(flow);
    const followed = await questionRow(task.id, asked.asked);
    expect(followed.question?.answer).toBe("B");
    expect(followed.question?.answeredBy).toBe("program");
    const thread = await unit.tasks.wholeThread(task.id);
    const answerRow = thread.find(
      (entry) => entry.kind === "answer" && entry.facts?.question === asked.asked
    );
    expect(answerRow?.text).toBe(
      "Nobody answered in time: the recommendation was followed."
    );
    expect(runs.continues(task.runId!)).toHaveLength(1);
    expect(runs.continues(task.runId!)[0].input?.prompt).toContain(
      'Answer to your question "Which mode?": B'
    );

    const late = await createWorkerTask({ title: "Late task" });
    const second = await flow.ask(late.sessionId!, {
      question: "Still which mode?",
      options: OPTIONS,
      recommendation: "A",
      followAfterMinutes: 5,
    });
    await drain(flow);
    expect(
      (await questionRow(late.id, second.asked)).question?.answer
    ).toBeUndefined();
    runs.finish(late.runId!, {
      status: "done",
      content: "STATUS: QUESTION - still which mode?",
    });
    await drain(flow);
    stops.pop()!();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    const restarted = new TaskFlowService();
    stops.push(
      restarted.initialize({
        tasks: unit.tasks,
        runs: runs as any,
        profiles,
        sessions,
        hierarchies,
        permissions: { approveAgentStart: async () => undefined },
        agents: agents as any,
        bus,
      })
    );
    flow = restarted;
    await drain(flow);
    await vi.advanceTimersByTimeAsync(1);
    await drain(flow);
    const lateRow = await questionRow(late.id, second.asked);
    expect(lateRow.question?.answer).toBe("A");
    expect(lateRow.question?.answeredBy).toBe("program");
  });

  it("a status line with no question makes one", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "Schema task", agent: "worker-one" },
    ]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, {
      status: "done",
      content: "I need the schema.\nSTATUS: QUESTION - need the schema",
    });
    await drain(flow);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.holder).toBeUndefined();
    expect(stored.waiting?.on).toBe("agent");
    expect(stored.waiting?.who).toBe(lead.id);
    const rowId = stored.waiting?.messageId;
    expect(rowId).toMatch(/^question-/);
    if (!rowId) throw new Error("missing question row id");
    const row = await questionRow(task.id, rowId);
    expect(row.text).toBe("need the schema");
    expect(row.question?.to).toBe(lead.id);
    expect(row.question?.options).toEqual([]);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      `The agent of "Schema task" asks (question ${rowId}): need the schema`
    );
    expect(calls[0].id).toBe(`${rowId}-asked`);
  });

  it("cancelling closes it", async () => {
    const task = await createWorkerTask({ title: "Cancelled task", team: true });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
    });
    await flow.cancel(task.id, { by: "person" });
    await drain(flow);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("cancelled");
    const row = await questionRow(task.id, asked.asked);
    expect(row.question?.answer).toBe("Cancelled");
    expect(row.question?.answeredBy).toBe("cancelled");
  });

  it("a lead with an open question plans again, and the question is still counted", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "First task", agent: "worker-one" },
    ]);
    const asked = await flow.ask(session.sessionId, {
      question: "Ship it?",
      options: OPTIONS,
      recommendation: "A",
    });
    expect(asked.to).toBe("person");
    await drain(flow);
    const main = await unit.tasks.get(answer.main.id);
    expect(main.waiting?.messageId).toBe(asked.asked);
    const more = await plan(session.sessionId, [
      { key: "next", title: "Second task", agent: "worker-two" },
    ]);
    const afterPlan = await unit.tasks.get(main.id);
    expect(afterPlan.status).toBe("in_review");
    expect(afterPlan.waiting?.on).toBe("person");
    expect(afterPlan.waiting?.messageId).toBe(asked.asked);
    expect(more.tasks[0].id).toBeTruthy();
    const second = await unit.tasks.get(more.tasks[0].id);
    runs.finish(second.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    const afterWake = await unit.tasks.get(main.id);
    expect(afterWake.status).toBe("in_review");
    expect(afterWake.waiting?.on).toBe("person");
    expect(afterWake.waiting?.messageId).toBe(asked.asked);
  });

  it("an answer that comes while the agent works is told at its end, once", async () => {
    const task = await createWorkerTask({ title: "Working task", team: true });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    expect((await unit.tasks.get(task.id)).status).toBe("in_review");
    await flow.answer(task.id, asked.asked, { option: "B", by: "person" });
    await drain(flow);
    expect(runs.continues(task.runId!)).toHaveLength(0);
    expect((await unit.tasks.get(task.id)).status).toBe("in_review");
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    const continues = runs.continues(task.runId!);
    expect(continues).toHaveLength(1);
    expect(continues[0].input?.prompt).toContain("B");
    expect(continues[0].input?.messageId).toMatch(/^task-message-/);
    runs.finish(task.runId!, {
      status: "done",
      content: "STATUS: DONE",
      turn: 2,
    });
    await drain(flow);
    expect(runs.continues(task.runId!)).toHaveLength(1);
  });

  it("an agent woken by a question that does not answer passes it to the person", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "Worker two task", agent: "worker-two" },
    ]);
    const target = await restTask(await unit.tasks.get(answer.tasks[0].id));
    const asked = await flow.ask(session.sessionId, {
      question: "Which data source?",
      options: OPTIONS,
      to: "worker-two",
    });
    await drain(flow);
    expect(runs.continues(target.runId!)).toHaveLength(1);
    runs.finish(target.runId!, {
      status: "done",
      content: "I did not answer.\nSTATUS: DONE",
      turn: 2,
    });
    await drain(flow);
    const row = await questionRow(answer.main.id, asked.asked);
    expect(row.question?.to).toBe("person");
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_review");
    expect(main.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Which data source?",
      messageId: asked.asked,
    });
    const thread = await unit.tasks.wholeThread(answer.main.id);
    expect(
      thread.some(
        (entry) =>
          entry.kind === "status" &&
          entry.text ===
            "The agent did not answer: the question goes to the person"
      )
    ).toBe(true);
  });

  it("a question to an agent at work waits for its turn", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "Worker two task", agent: "worker-two" },
    ]);
    const target = await unit.tasks.get(answer.tasks[0].id);
    const asked = await flow.ask(session.sessionId, {
      question: "Which data source?",
      options: OPTIONS,
      to: "worker-two",
    });
    await drain(flow);
    expect(runs.continues(target.runId!)).toHaveLength(0);
    const main = await unit.tasks.get(answer.main.id);
    expect(main.waiting?.on).toBe("agent");
    expect(main.waiting?.who).toBe(workerTwo.id);
    runs.finish(target.runId!, {
      status: "done",
      content: "STATUS: DONE",
    });
    await drain(flow);
    const continues = runs.continues(target.runId!);
    expect(continues).toHaveLength(1);
    expect(continues[0].input?.messageId).toBe(`${asked.asked}-asked`);
    expect(continues[0].input?.prompt).toContain(
      `The agent of "Main request" asks (question ${asked.asked}): Which data source?`
    );
    const stored = await unit.tasks.get(target.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.waiting).toBeFalsy();
  });

  it("the lead receives an answer with no other text", async () => {
    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "Worker two task", agent: "worker-two" },
    ]);
    const target = await restTask(await unit.tasks.get(answer.tasks[0].id));
    const asked = await flow.ask(session.sessionId, {
      question: "Which data source?",
      options: OPTIONS,
      recommendation: "B",
      to: "worker-two",
    });
    await drain(flow);
    expect(runs.continues(target.runId!)).toHaveLength(1);
    await flow.answer(answer.main.id, asked.asked, {
      option: "B",
      by: workerTwo.id,
    });
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls.at(-1)?.content).toBe(
      'Answer to your question "Which data source?": B'
    );
    expect(calls.at(-1)?.content).not.toContain("needs more work");
    expect(calls.at(-1)?.content).not.toContain("task_plan");
  });

  it("a card with no team asks the person", async () => {
    const task = await createWorkerTask({ title: "No team card" });
    const refused = await rejection(
      flow.ask(task.sessionId!, {
        question: "Who can answer?",
        options: OPTIONS,
        to: "worker-two",
      })
    );
    expect(refused).toBeInstanceOf(TaskError);
    expect(refused.code).toBe(400);
    expect(refused.message).toContain("You may ask: person");
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
    });
    expect(asked.to).toBe("person");
    await drain(flow);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.on).toBe("person");
    expect(stored.waiting?.messageId).toBe(asked.asked);
  });

  it("a retry or a start waits for an answer while a question is open", async () => {
    const task = await createWorkerTask({ title: "Retry with a question", team: true });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    const stopped = await flow.stop(task.id, { by: "person", reason: "wait" });
    expect(stopped.status).toBe("blocked");
    const continuesBefore = runs.continues(task.runId!).length;
    for (const action of [
      () => flow.retry(task.id, { by: "person" }),
      () => flow.start(task.id, { by: "person" }),
    ]) {
      const error = await rejection(action());
      expect(String(error?.message ?? error)).toContain("It waits for an answer");
    }
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.stoppedBy).toBe("person");
    expect(stored.waiting?.messageId).toBe(asked.asked);
    expect(runs.continues(task.runId!).length).toBe(continuesBefore);
  });

  it("a request for changes waits for an answer while a question is open", async () => {
    const task = await createWorkerTask({ title: "Changes with a question", team: true });
    const rested = await restTask(task);
    const asked = await flow.ask(rested.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    const continuesBefore = runs.continues(task.runId!).length;
    const error = await rejection(
      flow.requestChanges(task.id, { by: "person", text: "Change it" })
    );
    expect(String(error?.message ?? error)).toContain("It waits for an answer");
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.messageId).toBe(asked.asked);
    expect(runs.continues(task.runId!).length).toBe(continuesBefore);
    const thread = await unit.tasks.wholeThread(task.id);
    expect(thread.some((row) => row.text === "Change it")).toBe(false);
  });

  it("an option consequence or estimate longer than 500 characters is refused", async () => {
    const task = await createWorkerTask({ title: "Long option text", team: true });
    const longConsequence = await rejection(
      flow.ask(task.sessionId!, {
        question: "Which mode?",
        options: [{ label: "A", consequence: "x".repeat(501) }],
        to: "person",
      })
    );
    expect(String(longConsequence?.message ?? longConsequence)).toContain(
      "consequence must be at most 500 characters"
    );
    const longEstimate = await rejection(
      flow.ask(task.sessionId!, {
        question: "Which mode?",
        options: [{ label: "A", estimate: "y".repeat(501) }],
        to: "person",
      })
    );
    expect(String(longEstimate?.message ?? longEstimate)).toContain(
      "estimate must be at most 500 characters"
    );
  });

  it("moving a task with an open question to blocked is refused and keeps its mark", async () => {
    const task = await createWorkerTask({ title: "Move while asking", team: true });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    const before = await unit.tasks.get(task.id);
    expect(before.status).toBe("in_review");
    expect(before.holder).toBeTruthy();
    const error = await rejection(
      flow.move(task.id, "blocked", { by: "person" })
    );
    expect(String(error?.message ?? error)).toContain("It waits for an answer");
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.messageId).toBe(asked.asked);
    expect(stored.holder).toBe(before.holder);
  });

  it("assigning a task with an open question is refused and keeps its mark", async () => {
    const task = await createWorkerTask({ title: "Assign while asking", team: true });
    const asked = await flow.ask(task.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    const before = await unit.tasks.get(task.id);
    const cancelsBefore = runs.calls.filter((call) => call.kind === "cancel").length;
    const error = await rejection(
      flow.assign(task.id, { kind: "agent", agentProfileId: workerTwo.id }, { by: "person" })
    );
    expect(String(error?.message ?? error)).toContain("It waits for an answer");
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.messageId).toBe(asked.asked);
    expect(stored.holder).toBe(before.holder);
    expect(runs.calls.filter((call) => call.kind === "cancel").length).toBe(cancelsBefore);
  });

  it("an agent stopped with an open question: the question is still counted, the answer of the person releases it and is read first, and the one of an agent is held", async () => {
    const released = await createWorkerTask({
      title: "Stopped then released",
      team: true,
    });
    const first = await flow.ask(released.sessionId!, {
      question: "Which mode?",
      options: OPTIONS,
      to: "person",
    });
    const waitingMessage = await flow.message(released.id, {
      author: "person",
      text: "Also remember X",
    });
    expect(waitingMessage.delivered).toBe("when its turn ends");
    const stopped = await flow.stop(released.id, {
      by: "person",
      reason: "wait",
    });
    expect(stopped.status).toBe("blocked");
    expect(stopped.stoppedBy).toBe("person");
    expect(stopped.waiting?.on).toBe("person");
    expect(stopped.waiting?.messageId).toBe(first.asked);
    await flow.answer(released.id, first.asked, {
      option: "B",
      by: "person",
    });
    await drain(flow);
    const continues = runs.continues(released.runId!);
    expect(continues).toHaveLength(1);
    const prompt = String(continues[0].input?.prompt ?? "");
    expect(prompt).toContain('Answer to your question "Which mode?": B');
    expect(prompt).toContain("Also remember X");
    expect(prompt.indexOf('Answer to your question "Which mode?"')).toBeLessThan(
      prompt.indexOf("Also remember X")
    );
    const afterAnswer = await unit.tasks.get(released.id);
    expect(afterAnswer.status).toBe("in_progress");
    expect(afterAnswer.stoppedBy).toBeFalsy();
    expect(afterAnswer.waiting).toBeFalsy();

    const session = await leadSessionFor();
    const answer = await plan(session.sessionId, [
      { title: "Question to the lead", agent: "worker-one" },
    ]);
    const held = await unit.tasks.get(answer.tasks[0].id);
    const second = await flow.ask(held.sessionId!, {
      question: "Which schema?",
      options: OPTIONS,
    });
    expect(second.to).toBe(lead.id);
    await drain(flow);
    const stoppedHeld = await flow.stop(held.id, {
      by: "person",
      reason: "wait",
    });
    expect(stoppedHeld.waiting?.messageId).toBe(second.asked);
    await flow.answer(held.id, second.asked, {
      text: "Use the v2 schema",
      by: lead.id,
    });
    await drain(flow);
    const storedHeld = await unit.tasks.get(held.id);
    expect(storedHeld.status).toBe("blocked");
    expect(storedHeld.stoppedBy).toBe("person");
    expect(storedHeld.waiting?.on).toBe("person");
    expect(storedHeld.waiting?.who).toBe("person");
    expect(storedHeld.waiting?.messageId).toBeUndefined();
    expect(await flow.heldOf(held.id)).toBe(1);
    expect(runs.continues(held.runId!)).toHaveLength(0);
    const row = await questionRow(held.id, second.asked);
    expect(row.question?.answer).toBe("Use the v2 schema");
    expect(row.question?.answeredBy).toBe(lead.id);
  });
});
