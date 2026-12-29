import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { wakeMessageId } from "../../../../src/backend/core/task/wake";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import {
  TaskListTool,
  TaskMessageTool,
  TaskStopTool,
} from "../../../../src/backend/core/tools/builtin/task.tools";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface RunCall {
  kind: "start" | "continue" | "cancel";
  runId?: string;
  taskId?: string;
  request?: Record<string, any>;
  input?: Record<string, any>;
  reason?: string;
}

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;
  busyNext = false;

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
    if (this.busyNext) {
      this.busyNext = false;
      const error = new Error("busy") as Error & { agenticCode?: string };
      error.agenticCode = "BUSY";
      throw error;
    }
    const history = await this.sessions.history(runId).catch(() => []);
    if (
      history.some(
        (event) =>
          event.type === "user/message" && event.payload?.id === input.messageId
      )
    ) {
      return this.views.get(runId);
    }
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

  continues(): RunCall[] {
    return this.calls.filter((call) => call.kind === "continue");
  }

  cancels(): RunCall[] {
    return this.calls.filter((call) => call.kind === "cancel");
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

  constructor(private readonly sessions: SessionLogService) {}

  async runTurn(
    sessionId: string,
    input:
      | string
      | { content: string; id?: string; message?: Record<string, any> },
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
    if (this.sessions.isClosing()) return { cancelled: true };
    if (options.inputGuard) {
      const allowed = await options.inputGuard(message);
      if (!allowed) return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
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

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 2));
}

describe("TaskFlowService stop over RAM", () => {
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

  async function taskWithAgent(title: string, extra: Record<string, any> = {}) {
    return unit.tasks.create({
      title,
      status: "todo",
      agentProfileId: worker.id,
      ...extra,
    });
  }

  function toolDeps() {
    return {
      flow: () => flow,
      tasks: () => unit.tasks,
      sessions,
    };
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-stop");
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
      name: "Hold Team",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        { agentProfileId: workerTwo.id, parentAgentProfileId: lead.id },
      ],
    });
    teamId = created.id;
    workspaceId = await unit.newWorkspace("Stop workspace");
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

  it("a person stops an agent and nothing queued starts it", async () => {
    const task = await taskWithAgent("Hold me");
    await flow.start(task.id, { by: "person" });
    expect(runs.starts()).toHaveLength(1);
    const before: string[] = [];
    for (const text of ["first", "second", "third"]) {
      const sent = await flow.message(task.id, { author: lead.id, text });
      expect(sent.delivered).toBe("when its turn ends");
      before.push(sent.row.id);
      await tick();
    }
    expect(runs.continues()).toHaveLength(0);

    const stopped = await flow.stop(task.id, { by: "person" });
    expect(stopped.status).toBe("blocked");
    expect(stopped.stoppedBy).toBe("person");
    expect(stopped.holder).toBeUndefined();
    expect(stopped.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Stopped by the person",
    });
    expect(runs.cancels().map((call) => call.runId)).toEqual(["run-1"]);

    const message = await flow.message(task.id, {
      author: lead.id,
      text: "after stop",
    });
    expect(message.delivered).toBe("held");
    const finding = await unit.tasks.say({
      taskId: task.id,
      kind: "verdict",
      author: worker.id,
      text: "please fix the border",
    });
    expect(
      await flow.tell(
        task.id,
        finding.text,
        `task-message-${finding.id}`,
        { by: lead.id }
      )
    ).toBe(false);
    const check = await unit.tasks.say({
      taskId: task.id,
      kind: "check",
      author: "program",
      text: "unit tests failed",
    });
    expect(
      await flow.tell(
        task.id,
        check.text,
        `task-message-${check.id}`,
        { by: "program" }
      )
    ).toBe(false);
    await drain(flow);

    expect(runs.continues()).toHaveLength(0);
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("blocked");
    expect(fresh.stoppedBy).toBe("person");
    expect(await flow.heldOf(task.id)).toBe(6);
    const thread = await unit.tasks.wholeThread(task.id);
    const held = thread
      .filter((row) => row.kind === "status" && row.facts?.held)
      .map((row) => row.facts!.held);
    expect(held.sort()).toEqual(
      [message.row.id, finding.id, check.id].sort()
    );
    expect(before).toHaveLength(3);
  });

  it("the person writes and is read first, the rest in order", async () => {
    const task = await taskWithAgent("Read me");
    await flow.start(task.id, { by: "person" });
    await flow.message(task.id, { author: lead.id, text: "held one" });
    await tick();
    await flow.message(task.id, { author: lead.id, text: "held two" });
    await tick();
    await flow.stop(task.id, { by: "person" });
    const wrote = await flow.message(task.id, {
      author: "person",
      text: "continue with the other branch",
    });
    expect(wrote.delivered).toBe("now");
    const continues = runs.continues();
    expect(continues).toHaveLength(1);
    expect(continues[0].input.prompt).toBe(
      [
        "From the person: continue with the other branch",
        "",
        "This waited for you while you were stopped, in the order it was said:",
        "- From Lead Agent: held one",
        "- From Lead Agent: held two",
      ].join("\n")
    );
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_progress");
    expect(fresh.stoppedBy).toBeUndefined();
    expect(await flow.heldOf(task.id)).toBe(0);
  });

  it("one turn for all that waited, and the same delivery twice counts once", async () => {
    const task = await taskWithAgent("Once");
    await flow.start(task.id, { by: "person" });
    await flow.message(task.id, { author: lead.id, text: "held one" });
    await tick();
    await flow.message(task.id, { author: lead.id, text: "held two" });
    await tick();
    await flow.stop(task.id, { by: "person" });
    const wrote = await flow.message(task.id, {
      author: "person",
      text: "carry on",
    });
    expect(runs.continues()).toHaveLength(1);
    const id = `task-message-${wrote.row.id}`;
    expect(runs.continues()[0].input.messageId).toBe(id);
    expect(
      await flow.tell(task.id, "carry on", id, { by: "person" })
    ).toBe(true);
    expect(runs.continues()).toHaveLength(1);
    runs.finish("run-1", { status: "done", content: "Done\nSTATUS: DONE" });
    await drain(flow);
    expect(runs.continues()).toHaveLength(1);
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_review");
    expect(fresh.waiting?.why).toBe("Ready for approval");
  });

  it("try again releases it too", async () => {
    const task = await taskWithAgent("Retry me");
    await flow.start(task.id, { by: "person" });
    await flow.message(task.id, { author: lead.id, text: "held one" });
    await tick();
    await flow.stop(task.id, { by: "person" });
    const retried = await flow.retry(task.id, { by: "person" });
    expect(retried.status).toBe("in_progress");
    expect(retried.stoppedBy).toBeUndefined();
    expect(runs.continues()).toHaveLength(1);
    expect(runs.continues()[0].input.prompt).toBe(
      [
        "The person asks you to go on.",
        "",
        "This waited for you while you were stopped, in the order it was said:",
        "- From Lead Agent: held one",
      ].join("\n")
    );
    expect(await flow.heldOf(task.id)).toBe(0);
    await flow.stop(task.id, { by: "person" });
    const moved = await flow.move(task.id, "in_progress", { by: "person" });
    expect(moved.status).toBe("in_progress");
    expect(moved.stoppedBy).toBeUndefined();
    expect(runs.continues()).toHaveLength(2);
    expect(runs.continues()[1].input.prompt).toBe(
      "The person asks you to go on."
    );
  });

  it("what the lead sees of a stop of the person", async () => {
    const session = await leadSessionFor();
    const answer = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Main request", description: "The request" },
        tasks: [
          {
            key: "a",
            title: "Held one",
            description: "Do it",
            agent: "worker-one",
          },
          {
            key: "b",
            title: "Second one",
            description: "Do it",
            agent: "worker-one",
          },
          {
            key: "c",
            title: "Third one",
            description: "Do it",
            agent: "worker-one",
          },
        ],
      }
    );
    await drain(flow);
    const [first, second, third] = answer.tasks.map((entry) => entry.id);
    const stopped = await flow.stop(first, { by: "person" });
    expect(stopped.stoppedBy).toBe("person");
    const context = { sessionId: session.sessionId } as any;
    const messageAnswer = await new TaskMessageTool(toolDeps()).execute(
      { taskId: first, text: "one more thing" },
      context
    );
    expect(JSON.parse(messageAnswer.content)).toEqual({
      delivered: "held",
      note: "The person stopped this agent. It reads your message after the person writes to it.",
    });
    const listAnswer = await new TaskListTool(toolDeps()).execute({}, context);
    const listed = JSON.parse(listAnswer.content).open.find(
      (entry: any) => entry.id === first
    );
    expect(listed.stoppedBy).toBe("person");
    expect(listed.held).toBe(1);

    for (const id of [second, third]) {
      const task = await unit.tasks.get(id);
      runs.finish(task.runId!, { status: "done", content: "STATUS: DONE" });
      await drain(flow);
    }
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      `- Held one [${first}]: STOPPED BY THE PERSON - it waits for the person`
    );
    expect(calls[0].content).toContain(`- Second one [${second}]: DONE`);
    expect(calls[0].content).toContain(`- Third one [${third}]: DONE`);
    const stoppedThread = await unit.tasks.wholeThread(first);
    expect(
      stoppedThread.some(
        (row) => row.kind === "status" && row.facts?.told === true
      )
    ).toBe(true);

    await unit.tasks.settle(second, { notice: "due" });
    await flow.wake(session.sessionId);
    await drain(flow);
    const later = agents.forSession(session.sessionId);
    expect(later).toHaveLength(2);
    expect(later[1].content).not.toContain("STOPPED BY THE PERSON");
    expect(later[1].content).toContain(`- Second one [${second}]: DONE`);
  });

  it("a stop of the lead holds nothing", async () => {
    const session = await leadSessionFor();
    const answer = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Lead stop", description: "The request" },
        tasks: [
          {
            key: "a",
            title: "Queued task",
            description: "Do it",
            agent: "worker-one",
          },
          {
            key: "b",
            title: "Resting task",
            description: "Do it",
            agent: "worker-one",
          },
        ],
      }
    );
    await drain(flow);
    const [queuedId, restingId] = answer.tasks.map((entry) => entry.id);
    const queuedBefore = await unit.tasks.get(queuedId);
    await flow.message(queuedId, {
      author: lead.id,
      text: "queued while working",
    });
    await tick();
    const context = { sessionId: session.sessionId } as any;
    const stopped = await new TaskStopTool(toolDeps()).execute(
      { taskId: queuedId, reason: "too slow" },
      context
    );
    expect(JSON.parse(stopped.content)).toEqual({ stopped: true });
    expect(runs.continues()).toHaveLength(1);
    expect(runs.continues()[0].input.prompt).toBe("queued while working");
    expect(runs.continues()[0].runId).toBe(queuedBefore.runId);
    const afterStopByAgent = await unit.tasks.get(queuedId);
    expect(afterStopByAgent.stoppedBy).toBeUndefined();
    expect(afterStopByAgent.status).toBe("in_progress");
    expect(afterStopByAgent.attempts ?? 0).toBe(0);

    const resting = await unit.tasks.get(restingId);
    expect(resting.runId).toBeDefined();
    const stoppedResting = await new TaskStopTool(toolDeps()).execute(
      { taskId: restingId, reason: "rest" },
      context
    );
    expect(JSON.parse(stoppedResting.content)).toEqual({ stopped: true });
    const restingStored = await unit.tasks.get(restingId);
    expect(restingStored.status).toBe("blocked");
    expect(restingStored.stoppedBy).toBe("agent");
    expect(restingStored.attempts ?? 0).toBe(0);
    expect(restingStored.waiting).toEqual({
      on: "agent",
      who: lead.id,
      why: "Stopped: rest",
    });
    expect(runs.continues()).toHaveLength(1);
    const again = await new TaskStopTool(toolDeps()).execute(
      { taskId: restingId, reason: "again" },
      context
    );
    expect(again.isError).toBe(true);
    expect(again.content).toContain("Nothing of this task is running");
    const told = await flow.message(restingId, {
      author: lead.id,
      text: "go on",
    });
    expect(told.delivered).toBe("now");
    expect(runs.continues()).toHaveLength(2);
    expect(runs.continues()[1].input.prompt).toBe("go on");
    const released = await unit.tasks.get(restingId);
    expect(released.stoppedBy).toBeUndefined();
    expect(released.attempts ?? 0).toBe(0);
  });

  it("a second retry after a second stop tells the agent again", async () => {
    const task = await taskWithAgent("Twice retried");
    await flow.start(task.id, { by: "person" });
    await flow.stop(task.id, { by: "person" });
    await flow.retry(task.id, { by: "person" });
    expect(runs.continues()).toHaveLength(1);
    expect(runs.continues()[0].input.prompt).toBe(
      "The person asks you to go on."
    );
    await flow.stop(task.id, { by: "person" });
    const retried = await flow.retry(task.id, { by: "person" });
    expect(retried.status).toBe("in_progress");
    expect(runs.continues()).toHaveLength(2);
    expect(runs.continues()[1].input.prompt).toBe(
      "The person asks you to go on."
    );
    expect(runs.continues()[1].input.messageId).not.toBe(
      runs.continues()[0].input.messageId
    );
  });

  it("a wake already stored does not mark a stopped task told", async () => {
    const session = await leadSessionFor();
    const main = await unit.tasks.create({
      title: "Main request",
      status: "in_progress",
      agentProfileId: lead.id,
      workspaceId,
    });
    await unit.tasks.settle(main.id, {
      sessionId: session.sessionId,
      teamId,
    });
    const stoppedTask = await unit.tasks.create({
      title: "Held one",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    await unit.tasks.settle(stoppedTask.id, {
      sessionId: undefined,
      requesterSessionId: session.sessionId,
      teamId,
    });
    const dueTask = await unit.tasks.create({
      title: "Second one",
      status: "in_review",
      agentProfileId: worker.id,
      workspaceId,
    });
    await unit.tasks.settle(dueTask.id, {
      requesterSessionId: session.sessionId,
      teamId,
      status: "done",
      notice: "due",
    });
    await flow.start(stoppedTask.id, { by: "person" });
    await flow.stop(stoppedTask.id, { by: "person" });
    const due = await unit.tasks.get(dueTask.id);
    const storedId = wakeMessageId([due]);
    await sessions.append(session.sessionId, "user/message", {
      id: storedId,
      role: "user",
      content: "- Second one: DONE\nFull reports: task_read.",
      source: { kind: "task", taskId: main.id },
    });
    await flow.wake(session.sessionId);
    await drain(flow);
    const thread = await unit.tasks.wholeThread(stoppedTask.id);
    expect(
      thread.some(
        (row) => row.kind === "status" && row.facts?.told === true
      )
    ).toBe(false);
    await unit.tasks.settle(dueTask.id, { notice: "due" });
    await flow.wake(session.sessionId);
    await drain(flow);
    const calls = agents.forSession(session.sessionId);
    expect(calls).toHaveLength(1);
    expect(calls[0].content).toContain(
      `- Held one [${stoppedTask.id}]: STOPPED BY THE PERSON - it waits for the person`
    );
  });

  it("a waiting message is told with the next message when the stop could not tell it", async () => {
    const task = await taskWithAgent("Busy stop");
    await flow.start(task.id, { by: "person" });
    await flow.message(task.id, {
      author: lead.id,
      text: "queued while working",
    });
    await tick();
    runs.busyNext = true;
    const stopped = await flow.stop(task.id, { by: lead.id, reason: "wait" });
    expect(stopped.status).toBe("blocked");
    expect(stopped.stoppedBy).toBe("agent");
    expect(runs.continues()).toHaveLength(0);
    const told = await flow.message(task.id, {
      author: lead.id,
      text: "go on",
    });
    expect(told.delivered).toBe("now");
    expect(runs.continues()).toHaveLength(1);
    expect(runs.continues()[0].input.prompt).toBe(
      "queued while working\n\ngo on"
    );
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_progress");
    expect(fresh.stoppedBy).toBeUndefined();
  });

  it("routing a stopped task to an agent releases it with the person text", async () => {
    const task = await taskWithAgent("Routed after stop");
    await flow.start(task.id, { by: "person" });
    await flow.message(task.id, { author: lead.id, text: "held one" });
    await tick();
    await flow.stop(task.id, { by: "person" });
    const assigned = await flow.assign(
      task.id,
      { kind: "agent", agentProfileId: workerTwo.id },
      { by: "person" }
    );
    expect(assigned.status).toBe("in_progress");
    expect(assigned.stoppedBy).toBeUndefined();
    expect(runs.starts()).toHaveLength(2);
    expect(runs.starts()[1].request.prompt).toContain(
      [
        "The person asks you to go on.",
        "",
        "This waited for you while you were stopped, in the order it was said:",
        "- From Lead Agent: held one",
      ].join("\n")
    );
  });

  it("a stop is not a cancel", async () => {
    const parent = await taskWithAgent("Parent task");
    const child = await taskWithAgent("Child task", { parentId: parent.id });
    await flow.start(parent.id, { by: "person" });
    const stopped = await flow.stop(parent.id, {
      by: "person",
      reason: "check something",
    });
    expect(stopped.status).toBe("blocked");
    expect(stopped.status).not.toBe("cancelled");
    expect((await unit.tasks.get(child.id)).status).toBe("todo");
    expect(
      runs.cancels().map((call) => call.runId)
    ).toEqual(["run-1"]);
    runs.finish("run-1", { status: "cancelled" });
    await drain(flow);
    const fresh = await unit.tasks.get(parent.id);
    expect(fresh.status).toBe("blocked");
    expect(fresh.stoppedBy).toBe("person");
    expect(fresh.waiting?.why).toBe("Stopped by the person");
    const thread = await unit.tasks.wholeThread(parent.id);
    expect(thread.some((row) => row.kind === "report")).toBe(true);
    expect(
      thread.some(
        (row) =>
          row.kind === "status" &&
          row.text === "Stopped by the person: check something"
      )
    ).toBe(true);
    expect((await unit.tasks.get(child.id)).status).toBe("todo");
  });

  it("a stop from its conversation is one of the person", async () => {
    const task = await taskWithAgent("Conversation stop");
    await flow.start(task.id, { by: "person" });
    await flow.message(task.id, { author: lead.id, text: "queued meanwhile" });
    await tick();
    runs.finish("run-1", { status: "cancelled" });
    await drain(flow);
    expect(runs.continues()).toHaveLength(0);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("blocked");
    expect(stored.stoppedBy).toBe("person");
    expect(stored.notice).toBeUndefined();
    expect(stored.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Stopped from its conversation",
    });
    expect(await flow.heldOf(task.id)).toBe(1);
    const held = await flow.message(task.id, {
      author: lead.id,
      text: "after the stop",
    });
    expect(held.delivered).toBe("held");
    expect(await flow.heldOf(task.id)).toBe(2);
  });

  it("two stops at once: one stops, the other gets 409", async () => {
    const task = await taskWithAgent("Twice");
    await flow.start(task.id, { by: "person" });
    const results = await Promise.allSettled([
      flow.stop(task.id, { by: "person" }),
      flow.stop(task.id, { by: "person" }),
    ]);
    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter((entry) => entry.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const error = (rejected[0] as PromiseRejectedResult).reason;
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);
    expect((error as TaskTransitionError).message).toContain(
      "Nothing of this task is running"
    );
    expect((await unit.tasks.get(task.id)).status).toBe("blocked");
  });

  it("a stop that arrives with the end of the run leaves the end", async () => {
    const task = await taskWithAgent("Ended first");
    await flow.start(task.id, { by: "person" });
    runs.finish("run-1", { status: "done", content: "All good\nSTATUS: DONE" });
    const outcome = await flow
      .stop(task.id, { by: "person" })
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect(outcome).toBeInstanceOf(TaskTransitionError);
    expect((outcome as TaskTransitionError).message).toContain(
      "Nothing of this task is running"
    );
    await drain(flow);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_review");
    expect(stored.waiting?.why).toBe("Ready for approval");
    expect(stored.stoppedBy).toBeUndefined();
  });

  it("an agent that divided its work and was stopped hears its wake after the person writes", async () => {
    const middleTeam = await hierarchies.create({
      name: "Divided Team",
      rootAgentId: lead.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        {
          agentProfileId: workerTwo.id,
          parentAgentProfileId: worker.id,
        },
      ],
    });
    const session = await leadSessionFor(middleTeam.id);
    const answer = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Middle main", description: "The request" },
        tasks: [
          {
            key: "m",
            title: "Middle task",
            description: "Do it",
            agent: "worker-one",
          },
        ],
      }
    );
    await drain(flow);
    const middleId = answer.tasks[0].id;
    const middle = await unit.tasks.get(middleId);
    const middleSession = middle.sessionId!;
    const divided = await flow.plan(
      { sessionId: middleSession },
      {
        tasks: [
          {
            key: "s",
            title: "Subtask",
            description: "Do it",
            agent: "worker-two",
          },
        ],
      }
    );
    await drain(flow);
    const subtaskId = divided.tasks[0].id;
    const subtask = await unit.tasks.get(subtaskId);
    expect(subtask.requesterSessionId).toBe(middleSession);
    await flow.stop(middleId, { by: "person" });
    expect((await unit.tasks.get(middleId)).stoppedBy).toBe("person");
    runs.finish(subtask.runId!, {
      status: "done",
      content: "Need info\nSTATUS: BLOCKED - need info",
    });
    await drain(flow);
    expect(runs.continues()).toHaveLength(0);
    expect((await unit.tasks.get(subtaskId)).notice).toBe("due");

    const wrote = await flow.message(middleId, {
      author: "person",
      text: "carry on",
    });
    expect(wrote.delivered).toBe("now");
    const release = runs.continues();
    expect(release).toHaveLength(1);
    expect(release[0].runId).toBe(middle.runId);
    expect(release[0].input.prompt).toBe("From the person: carry on");
    runs.finish(middle.runId!, {
      status: "done",
      content: "Waiting\nSTATUS: DONE",
    });
    await drain(flow);
    const wake = runs.continues().find(
      (call) =>
        call.runId === middle.runId &&
        String(call.input?.messageId ?? "").startsWith("task-wake-")
    );
    expect(wake).toBeDefined();
    expect(String(wake!.input!.prompt)).toContain(
      `- Subtask [${subtaskId}]: BLOCKED - need info`
    );
    expect((await unit.tasks.get(subtaskId)).notice).toBe("sent");
    const freshMiddle = await unit.tasks.get(middleId);
    expect(freshMiddle.status).toBe("in_progress");
  });

  it("a finding that was told is not told again at the end of the turn", async () => {
    const task = await taskWithAgent("Finding");
    await flow.start(task.id, { by: "person" });
    const finding = await unit.tasks.say({
      taskId: task.id,
      kind: "verdict",
      author: worker.id,
      text: "please fix the border",
    });
    expect(
      await flow.tell(
        task.id,
        finding.text,
        `task-message-${finding.id}`,
        { by: lead.id }
      )
    ).toBe(true);
    expect(runs.continues()).toHaveLength(1);
    runs.finish("run-1", { status: "done", content: "Fixed\nSTATUS: DONE" });
    await drain(flow);
    expect(runs.continues()).toHaveLength(1);
    const fresh = await unit.tasks.get(task.id);
    expect(fresh.status).toBe("in_review");
    expect(fresh.waiting?.why).toBe("Ready for approval");
  });
});
