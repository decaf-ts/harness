import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { wakeMessageId } from "../../../../src/backend/core/task/wake";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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
  failStart?: Error;

  constructor(private readonly sessions: SessionLogService) {}

  async start(request: Record<string, any>) {
    if (this.failStart) throw this.failStart;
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

  /** Changes the stored view without firing the end listeners. */
  update(runId: string, patch: Partial<AgenticRunView>) {
    const current = this.views.get(runId)!;
    this.views.set(runId, { ...current, ...patch } as AgenticRunView);
  }

  starts(): RunCall[] {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues(): RunCall[] {
    return this.calls.filter((call) => call.kind === "continue");
  }
}

interface AgentCall {
  sessionId: string;
  content: string;
  id?: string;
  source?: Record<string, any>;
  guard?: (message: unknown) => Promise<boolean>;
}

class FakeAgents {
  calls: AgentCall[] = [];
  failNext?: Error;
  storeWithoutCommitNext = false;

  constructor(private readonly sessions: SessionLogService) {}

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
    const call: AgentCall = {
      sessionId,
      content,
      id,
      source: message.source,
      guard: options.inputGuard
        ? async (entry) => Boolean(await options.inputGuard!(entry))
        : undefined,
    };
    this.calls.push(call);
    if (this.sessions.isClosing()) return { cancelled: true };
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = undefined;
      throw error;
    }
    if (options.inputGuard) {
      const allowed = await options.inputGuard(message);
      if (!allowed) return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
    if (this.storeWithoutCommitNext) {
      this.storeWithoutCommitNext = false;
      return { cancelled: true };
    }
    options.onInputCommitted?.();
    return { cancelled: false };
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

describe("TaskFlowService wake over RAM", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let stop: () => void;
  let lead: any;
  let worker: any;
  let workerTwo: any;
  let teamId: string;
  let workspaceId: string;
  let turnCounter = 0;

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

  async function leadSession() {
    return leadSessionFor(teamId);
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

  async function endTurn(
    sessionId: string,
    options: {
      status?: string;
      text?: string;
      turnId?: string;
      error?: unknown;
    } = {}
  ) {
    const turnId = options.turnId ?? `turn-${++turnCounter}`;
    if (options.text !== undefined) {
      await sessions.append(sessionId, "assistant/message", {
        message: {
          id: `assistant-${turnId}`,
          role: "assistant",
          content: options.text,
        },
        turnId,
      });
    }
    const payload: Record<string, any> = {
      turnId,
      status: options.status ?? "done",
      steps: 1,
      finishReason: options.status === "failed" ? "error" : "stop",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
    if (options.error !== undefined) {
      payload.error =
        typeof options.error === "string"
          ? { name: "Error", message: options.error }
          : options.error;
    }
    await sessions.append(sessionId, "turn/end", payload);
    await bus.dispatch(SESSION_LIVE_CHANNEL, { sessionId });
    await drain(flow);
    return turnId;
  }

  function auth(): { by: string } {
    return { by: "person" };
  }

  beforeEach(async () => {
    turnCounter = 0;
    unit = await bootScopingUnit("harness-task-wake");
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
    workspaceId = await unit.newWorkspace("Wake workspace");
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      bus,
    });
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  it("three tasks that end one after the other make one wake with three lines", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "Task A", agent: "worker-one" },
      { title: "Task B", agent: "worker-two" },
      { title: "Task C", agent: "worker-one" },
    ]);
    expect(runs.starts()).toHaveLength(3);
    const ids = answer.tasks.map((task) => task.id);
    for (let index = 0; index < 3; index += 1) {
      const task = await unit.tasks.get(ids[index]);
      runs.finish(task.runId!, {
        status: "done",
        content: `Report body ${index}\nSTATUS: DONE`,
      });
      await drain(flow);
      expect(agents.forSession(session.sessionId)).toHaveLength(
        index === 2 ? 1 : 0
      );
    }
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    const content = calls[0].content;
    expect(content).toContain(`- Task A [${ids[0]}]: DONE`);
    expect(content).toContain(`- Task B [${ids[1]}]: DONE`);
    expect(content).toContain(`- Task C [${ids[2]}]: DONE`);
    expect(content).toContain("Full reports: task_read.");
    expect(content).not.toContain("Report body");
    expect(content.indexOf("Task A")).toBeLessThan(content.indexOf("Task B"));
    expect(content.indexOf("Task B")).toBeLessThan(content.indexOf("Task C"));
    expect(calls[0].id).toMatch(/^task-wake-[0-9a-f]{40}$/);
    expect(calls[0].source).toEqual({
      kind: "task",
      taskId: answer.main.id,
    });
    for (const id of ids) {
      const task = await unit.tasks.get(id);
      expect(task.status).toBe("done");
      expect(task.notice).toBe("sent");
    }
  });

  it("a blocked one wakes at once and says how many still work", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "Blocked task" },
      { title: "Second task", agent: "worker-two" },
      { title: "Third task" },
    ]);
    const first = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(first.runId!, {
      status: "done",
      content: "STATUS: BLOCKED - waiting on credentials",
    });
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      `- Blocked task [${answer.tasks[0].id}]: BLOCKED - waiting on credentials`
    );
    expect(calls[0].content).toContain("2 task(s) still work.");
    expect(calls[0].content).toContain("Full reports: task_read.");
    const blocked = await unit.tasks.get(answer.tasks[0].id);
    expect(blocked.status).toBe("blocked");
    expect(blocked.waiting).toEqual({
      on: "external",
      who: "person",
      why: "waiting on credentials",
    });
    expect(blocked.notice).toBe("sent");
  });

  it("a turn that runs holds the wake, and what ends meanwhile goes in it", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "Held A" },
      { title: "Held B", agent: "worker-two" },
    ]);
    const release = sessions.beginTurn(
      session.sessionId,
      new AbortController(),
      "lead-turn"
    );
    try {
      for (const entry of answer.tasks) {
        const task = await unit.tasks.get(entry.id);
        runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
        await drain(flow);
      }
      expect(agents.forSession(session.sessionId)).toHaveLength(0);
    } finally {
      release();
    }
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(`- Held A [${answer.tasks[0].id}]: DONE`);
    expect(calls[0].content).toContain(`- Held B [${answer.tasks[1].id}]: DONE`);
  });

  it("the same wake is delivered once, also when the service starts again", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Once task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    stop();
    await unit.tasks.settle(task.id, { notice: "due" });
    const fresh = await unit.tasks.get(task.id);
    const storedId = wakeMessageId([fresh]);
    await sessions.append(session.sessionId, "user/message", {
      id: storedId,
      role: "user",
      content: "A wake already stored",
      source: { kind: "task", taskId: answer.main.id },
    });
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions,
      hierarchies,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      bus,
    });
    await flow.wake(session.sessionId);
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    expect((await unit.tasks.get(task.id)).notice).toBe("sent");
  });

  it("the text of a report is never in the wake", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Quiet task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, {
      status: "done",
      content: "SECRET_REPORT_BODY_LINE\nSTATUS: DONE",
    });
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).not.toContain("SECRET_REPORT_BODY_LINE");
    expect(calls[0].content).toContain("DONE");
    const thread = await unit.tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) =>
          row.kind === "report" && row.text.includes("SECRET_REPORT_BODY_LINE")
      )
    ).toBe(true);
  });

  it("with nothing open, the main task waits for the person", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Last task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    const turnId = await endTurn(session.sessionId, {
      status: "done",
      text: "All done here.",
    });
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_review");
    expect(main.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Ready for approval",
    });
    const thread = await unit.tasks.wholeThread(main.id);
    const report = thread.find((row) => row.id === `report-${turnId}`);
    expect(report?.kind).toBe("report");
    expect(report?.text).toBe("All done here.");
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
  });

  it("a failure tells who the place says", async () => {
    const personTeam = await hierarchies.create({
      name: "Strict Team",
      rootAgentId: lead.id,
      nodes: [
        {
          agentProfileId: workerTwo.id,
          parentAgentProfileId: lead.id,
          onFailure: "person",
        },
      ],
    });
    const strictSession = await leadSessionFor(personTeam.id);
    const strictPlan = await plan(strictSession.sessionId, [
      { title: "Strict task", agent: "worker-two" },
    ]);
    const strictTask = await unit.tasks.get(strictPlan.tasks[0].id);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      runs.finish(strictTask.runId!, { status: "error", error: "boom" });
      await drain(flow);
    }
    const blockedPerson = await unit.tasks.get(strictTask.id);
    expect(blockedPerson.status).toBe("blocked");
    expect(blockedPerson.attempts).toBe(3);
    expect(blockedPerson.notice).toBeUndefined();
    expect(agents.forSession(strictSession.sessionId)).toHaveLength(0);

    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Failing task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      runs.finish(task.runId!, { status: "error", error: "boom" });
      await drain(flow);
    }
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      `- Failing task [${task.id}]: FAILED - Failed 3 times: boom`
    );
    expect((await unit.tasks.get(task.id)).notice).toBe("sent");
  });

  it("one blocked and already told, two that finish after it: one more wake, when the last ends", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "First blocked" },
      { title: "Later A", agent: "worker-two" },
      { title: "Later B" },
    ]);
    const first = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(first.runId!, {
      status: "done",
      content: "STATUS: BLOCKED - needs a key",
    });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    for (const index of [1, 2]) {
      const task = await unit.tasks.get(answer.tasks[index].id);
      runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
      await drain(flow);
    }
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(2);
    expect(calls[1].content).toContain(
      `- Later A [${answer.tasks[1].id}]: DONE`
    );
    expect(calls[1].content).toContain(
      `- Later B [${answer.tasks[2].id}]: DONE`
    );
    expect(calls[1].content).not.toContain("First blocked");
    expect(calls[1].content).not.toContain("still work");
  });

  it("a start that fails tells the requester", async () => {
    const session = await leadSession();
    runs.failStart = new Error("No model");
    const answer = await plan(session.sessionId, [{ title: "Unstartable" }]);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      `- Unstartable [${answer.tasks[0].id}]: BLOCKED - It could not start: No model`
    );
    const task = await unit.tasks.get(answer.tasks[0].id);
    expect(task.status).toBe("blocked");
    expect(task.waiting?.why).toBe("It could not start: No model");
    expect(task.notice).toBe("sent");
  });

  it("tell reaches the lead by a turn and an agent by its run", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Work item" }]);
    await flow.tell(
      answer.main.id,
      "Please split it in two.",
      "task-message-main"
    );
    await drain(flow);
    const leadCalls = agents.forSession(session.sessionId);
    expect(leadCalls).toHaveLength(1);
    expect(leadCalls[0].content).toContain(
      'The task "Main request" needs more work:'
    );
    expect(leadCalls[0].content).toContain("Please split it in two.");
    expect(leadCalls[0].content).toContain(
      "Add a subtask that solves it with task_plan."
    );
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_progress");
    expect(main.holder).toMatch(/^flow-/);

    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.update(task.runId!, { status: "done" });
    await flow.tell(task.id, "Do it the other way.", "task-message-run");
    await drain(flow);
    const continues = runs.continues();
    expect(continues).toHaveLength(1);
    expect(continues[0].runId).toBe(task.runId);
    expect(continues[0].input?.prompt).toBe("Do it the other way.");
    expect(continues[0].input?.messageId).toBe("task-message-run");
    expect(continues[0].input?.source).toEqual({
      kind: "task",
      taskId: task.id,
    });
    const told = await unit.tasks.get(task.id);
    expect(told.holder).toMatch(/^flow-/);
    expect(told.status).toBe("in_progress");
  });

  it("an agent that divided its work rests, with no status line asked", async () => {
    const nested = await hierarchies.create({
      name: "Nested Team",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        { agentProfileId: workerTwo.id, parentAgentProfileId: worker.id },
      ],
    });
    const session = await leadSessionFor(nested.id);
    const answer = await plan(session.sessionId, [
      { title: "Middle work", agent: "worker-one" },
    ]);
    const middle = await unit.tasks.get(answer.tasks[0].id);
    expect(middle.runId).toBeTruthy();
    await flow.plan(
      { sessionId: middle.sessionId! },
      {
        tasks: [
          {
            key: "sub",
            title: "Sub work",
            description: "Under the middle",
            agent: "worker-two",
          },
        ],
      }
    );
    await drain(flow);
    expect(runs.starts()).toHaveLength(2);
    runs.finish(middle.runId!, {
      status: "done",
      content: "No status line, and I am done for now.",
    });
    await drain(flow);
    expect(runs.continues()).toHaveLength(0);
    const rested = await unit.tasks.get(middle.id);
    expect(rested.status).toBe("in_progress");
    expect(rested.holder).toBeUndefined();
  });

  it("a question wakes at once", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "Curious task" },
      { title: "Busy task", agent: "worker-two" },
    ]);
    const first = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(first.runId!, {
      status: "done",
      content: "STATUS: QUESTION - Which database?",
    });
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    const rowId = calls[0].content.match(/\(question ([^)]+)\)/)?.[1];
    expect(rowId, calls[0].content).toMatch(/^question-/);
    expect(calls[0].id).toBe(`${rowId}-asked`);
    expect(calls[0].content).toContain(
      `The agent of "Curious task" asks (question ${rowId}): Which database?`
    );
    const thread = await unit.tasks.wholeThread(first.id);
    const row = thread.find((entry) => entry.id === rowId);
    expect(row?.kind).toBe("question");
    expect(row?.text).toBe("Which database?");
    expect(row?.question?.options).toEqual([]);
    const question = await unit.tasks.get(first.id);
    expect(question.status).toBe("in_review");
    expect(question.waiting?.who).toBe("person");
    expect(question.waiting?.messageId).toBe(rowId);
  });

  it("cancelling the task above wakes nobody", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "Child to cancel" },
    ]);
    await flow.cancel(answer.main.id, auth());
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(0);
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("cancelled");
    const child = await unit.tasks.get(answer.tasks[0].id);
    expect(child.status).toBe("cancelled");
    expect(child.notice).toBeUndefined();
  });

  it("a turn of the lead that failed does not finish the main task", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "After wake" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    await endTurn(session.sessionId, {
      status: "failed",
      error: "provider down",
    });
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("blocked");
    expect(main.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The lead stopped: provider down",
    });
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
  });

  it("starting the main task tells the lead and makes no run", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Under main" }]);
    expect(runs.starts()).toHaveLength(1);
    await flow.start(answer.main.id, auth());
    await drain(flow);
    expect(runs.starts()).toHaveLength(1);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      "The person asks you to go on with this task."
    );
    expect(calls[0].content).toContain(
      'The task "Main request" needs more work:'
    );
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_progress");
  });

  it("two messages at once reach the agent once each", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Chatty task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    const [first, second] = await Promise.all([
      flow.message(task.id, { author: "person", text: "First note" }),
      flow.message(task.id, { author: "person", text: "Second note" }),
    ]);
    expect(first.delivered).toBe("when its turn ends");
    expect(second.delivered).toBe("when its turn ends");
    expect(runs.continues()).toHaveLength(0);
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    const continues = runs.continues();
    expect(continues).toHaveLength(1);
    const prompt = String(continues[0].input?.prompt);
    expect(prompt.split("First note")).toHaveLength(2);
    expect(prompt.split("Second note")).toHaveLength(2);
    const rows = (await unit.tasks.wholeThread(task.id)).filter(
      (row) => row.kind === "message"
    );
    expect(continues[0].input?.messageId).toBe(
      `task-message-${rows[rows.length - 1].id}`
    );
  });

  it("a message to a task that never ran is in its first request", async () => {
    const task = await unit.tasks.create({
      title: "Never ran",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    const answer = await flow.message(task.id, {
      author: "person",
      text: "Please include X in the report",
    });
    expect(answer.delivered).toBe("when it starts");
    await flow.start(task.id, auth());
    await drain(flow);
    const starts = runs.starts();
    expect(starts).toHaveLength(1);
    expect(String(starts[0].request?.prompt)).toContain(
      "Please include X in the report"
    );
  });

  it("the person writes to a lead that failed, and the main task ends", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Retry child" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    await endTurn(session.sessionId, {
      status: "failed",
      error: "model unreachable",
    });
    expect((await unit.tasks.get(answer.main.id)).status).toBe("blocked");
    await sessions.append(session.sessionId, "user/message", {
      id: "person-retry",
      role: "user",
      content: "Go on, try again",
    });
    await drain(flow);
    const going = await unit.tasks.get(answer.main.id);
    expect(going.status).toBe("in_progress");
    expect(going.waiting).toBeUndefined();
    await endTurn(session.sessionId, {
      status: "done",
      text: "Finished after the retry.",
    });
    const finished = await unit.tasks.get(answer.main.id);
    expect(finished.status).toBe("in_review");
    expect(finished.waiting?.on).toBe("person");
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
  });

  it("an agent that went on after a message and forgets its status line is asked for it", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Forgetting" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    runs.finish(task.runId!, {
      status: "done",
      content: "STATUS: BLOCKED - need more input",
    });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    const sent = await flow.message(task.id, {
      author: "lead-agent",
      text: "Here is the input you need",
    });
    expect(sent.delivered).toBe("now");
    await drain(flow);
    expect(runs.continues()).toHaveLength(1);
    runs.finish(task.runId!, {
      status: "done",
      content: "I did the work but wrote no line.",
    });
    await drain(flow);
    const continues = runs.continues();
    expect(continues).toHaveLength(2);
    expect(String(continues[1].input?.prompt)).toContain(
      "Your report has no status line"
    );
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_progress");
    expect(fresh.holder).toMatch(/^flow-/);
  });

  it("one that fails after a finding is tried again", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Fragile" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    const queued = await flow.message(task.id, {
      author: "lead-agent",
      text: "FINDING: the fix broke another test",
    });
    expect(queued.delivered).toBe("when its turn ends");
    runs.finish(task.runId!, { status: "error", error: "boom" });
    await drain(flow);
    expect(runs.continues()).toHaveLength(1);
    runs.finish(task.runId!, { status: "error", error: "boom" });
    await drain(flow);
    const continues = runs.continues();
    expect(continues).toHaveLength(2);
    expect(String(continues[1].input?.prompt)).toContain(
      "The last run stopped: boom"
    );
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_progress");
    expect(fresh.attempts).toBe(1);
  });

  it("a fourth subtask starts after the first three end", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [
      { title: "Q1" },
      { title: "Q2", agent: "worker-two" },
      { title: "Q3" },
      { title: "Q4", agent: "worker-two" },
    ]);
    expect(runs.starts()).toHaveLength(3);
    const finishTask = async (id: string) => {
      const task = await unit.tasks.get(id);
      runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
      await drain(flow);
    };
    await finishTask(answer.tasks[0].id);
    expect(runs.starts()).toHaveLength(4);
    for (const id of [
      answer.tasks[1].id,
      answer.tasks[2].id,
      answer.tasks[3].id,
    ]) {
      await finishTask(id);
    }
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    for (const id of answer.tasks.map((task) => task.id)) {
      expect(calls[0].content).toContain(`[${id}]: DONE`);
    }
  });

  it("a message to a task that never ran is not told again when its first run ends", async () => {
    const task = await unit.tasks.create({
      title: "Never ran twice",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    const answer = await flow.message(task.id, {
      author: "person",
      text: "Include X please",
    });
    expect(answer.delivered).toBe("when it starts");
    await flow.start(task.id, auth());
    await drain(flow);
    const running = await unit.tasks.get(task.id);
    runs.finish(running.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect(runs.continues()).toHaveLength(0);
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_review");
    expect(fresh.waiting?.why).toBe("Ready for approval");
  });

  it("a lead that cannot start blocks the main task", async () => {
    const session = await leadSession();
    const main = await unit.tasks.create({
      title: "Stalled main",
      status: "in_progress",
      agentProfileId: lead.id,
      workspaceId,
    });
    await unit.tasks.settle(main.id, {
      sessionId: session.sessionId,
      teamId,
    });
    agents.failNext = new Error("No model");
    await flow.start(main.id, auth());
    await drain(flow);
    const blocked = await unit.tasks.get(main.id);
    expect(blocked.status).toBe("blocked");
    expect(blocked.waiting).toEqual({
      on: "person",
      who: "person",
      why: "The lead could not start: No model",
    });
    expect(blocked.holder).toBeUndefined();
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
  });

  it("a wake does not store or block while the server closes", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Closing task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    sessions.closeTurns();
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    expect(agents.forSession(session.sessionId)).toHaveLength(1);
    const history = await sessions.history(session.sessionId);
    expect(
      history.some(
        (event) =>
          event.type === "user/message" && event.payload?.source?.kind === "task"
      )
    ).toBe(false);
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_progress");
    expect(main.waiting).toBeUndefined();
  });

  it("a wake whose message was already stored is not stored twice", async () => {
    const session = await leadSession();
    const answer = await plan(session.sessionId, [{ title: "Stored wake task" }]);
    const task = await unit.tasks.get(answer.tasks[0].id);
    agents.storeWithoutCommitNext = true;
    runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
    await drain(flow);
    const history = await sessions.history(session.sessionId);
    const wakeMessages = history.filter(
      (event) =>
        event.type === "user/message" && event.payload?.source?.kind === "task"
    );
    expect(wakeMessages).toHaveLength(1);
    const main = await unit.tasks.get(answer.main.id);
    expect(main.status).toBe("in_progress");
    expect(main.waiting).toBeUndefined();
    expect((await unit.tasks.get(task.id)).notice).toBe("sent");
  });

  it("a message to the lead main task reaches the lead", async () => {
    const session = await leadSession();
    const main = await unit.tasks.create({
      title: "Lead main message",
      status: "in_progress",
      agentProfileId: lead.id,
      workspaceId,
    });
    await unit.tasks.settle(main.id, {
      sessionId: session.sessionId,
      teamId,
    });
    const release = sessions.beginTurn(
      session.sessionId,
      new AbortController(),
      "lead-busy"
    );
    let busy: { delivered: string };
    try {
      busy = await flow.message(main.id, {
        author: "person",
        text: "Later please",
      });
    } finally {
      release();
    }
    expect(busy.delivered).toBe("when its turn ends");
    expect(agents.forSession(session.sessionId)).toHaveLength(0);
    const sent = await flow.message(main.id, {
      author: "person",
      text: "Add the export button",
    });
    expect(sent.delivered).toBe("now");
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain("Add the export button");
    expect(calls[0].content).toContain("needs more work");
  });
});
