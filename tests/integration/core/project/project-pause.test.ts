import "reflect-metadata";
import { Repository, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ProjectPausedError } from "../../../../src/backend/core/project/errors";
import { registerProjectAdmission } from "../../../../src/backend/core/project/projectAdmission";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskTransitionError } from "../../../../src/backend/core/task/errors";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import "../../../../src/backend/core/workflow/WorkflowService";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { SessionsApiService } from "../../../../src/backend/server/services/SessionsApiService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function resetWorkflowSingletons(): void {
  const cache = (Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  }).cache;
  for (const key of ["harness-workflows"]) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    if (key.startsWith("harness_workflow")) delete repositories[key];
  }
}

class FakeRuns {
  calls: Array<{ kind: string; runId?: string; taskId?: string; input?: any }> = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: SessionLogService) {}

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, taskId: request.taskId });
    await this.sessions.createSession({
      sessionId: runId,
      title: `Run ${runId}`,
      model: "mock-model",
      agentProfileId: request.rootAgentId,
      ...(request.taskId ? { taskId: request.taskId } : {}),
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

  async cancel(runId: string) {
    const current = this.views.get(runId);
    this.calls.push({ kind: "cancel", runId });
    if (current) this.views.set(runId, { ...current, status: "cancelled" });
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
    const current = this.views.get(runId)!;
    const view = { ...current, ...patch } as AgenticRunView;
    this.views.set(runId, view);
    for (const listener of [...this.listeners]) listener(view);
    return view;
  }

  starts() {
    return this.calls.filter((call) => call.kind === "start");
  }

  continues() {
    return this.calls.filter((call) => call.kind === "continue");
  }
}

class FakeAgents {
  calls: Array<{ sessionId: string; content: string; id?: string }> = [];

  constructor(private readonly sessions: SessionLogService) {}

  async runTurn(
    sessionId: string,
    input: string | { content: string; id?: string; message?: Record<string, any> },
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
    this.calls.push({ sessionId, content, id });
    if (this.sessions.isClosing()) return { cancelled: true };
    if (options.inputGuard) {
      const allowed = await options.inputGuard(message);
      if (!allowed) return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
    options.onInputCommitted?.();
    return { cancelled: false };
  }

  forSession(sessionId: string) {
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

function stubLlm(text = "llm-output") {
  return {
    provider: "mock",
    modelName: "mock-model",
    stream: async (_request: unknown, onChunk: any) => {
      onChunk({ type: "text-delta", text });
      return {
        message: { id: "m", role: "assistant", content: text },
        usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
        finishReason: "stop",
        logprobs: [],
      };
    },
  };
}

const stubCost = () => ({
  record: () => ({
    totalCost: 0,
    inputCost: 0,
    outputCost: 0,
    currency: "USD",
    inputTokens: 0,
    outputTokens: 0,
    priceKnown: true,
  }),
});

describe("the pause and archive of a project over RAM", () => {
  let unit: ScopingUnit;
  let bus: EventBus;
  let sessions: SessionLogService;
  let profiles: AgentProfileService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let worker: any;
  let workspaceId: string;
  let project: { id: string; workspaceId?: string; workspaceIds: string[] };
  let stopFlow: () => void;
  let stopAdmission: () => void;
  let stopWorkflows: (() => void) | undefined;
  let workflows: WorkflowService;

  async function newSession(extra: Record<string, any> = {}) {
    return sessions.createSession({
      title: "Conversation",
      model: "mock-model",
      workspaceId,
      status: "active",
      ...extra,
    });
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-project-pause");
    resetWorkflowSingletons();
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    worker = await profiles.create({
      name: "Worker",
      description: "Worker",
      persona: "You are Worker.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    workspaceId = await unit.newWorkspace("Pause workspace");
    project = await unit.projects.create({
      name: "Alpha",
      key: "ALP",
      workspaceId,
    });
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions);
    flow = new TaskFlowService();
    stopFlow = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles,
      sessions,
      permissions: { approveAgentStart: async () => undefined },
      agents: agents as any,
      bus,
      projects: unit.projects,
    });
    stopAdmission = registerProjectAdmission(bus, {
      projects: unit.projects,
      sessions,
    });
    workflows = Service.get<WorkflowService>("harness-workflows");
  });

  afterEach(async () => {
    stopAdmission?.();
    stopFlow?.();
    stopWorkflows?.();
    stopWorkflows = undefined;
    await unit.dispose();
  });

  function bootLoop() {
    new SystemPromptService();
    const tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const selector = new LlmSelector();
    return selector
      .boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" })
      .then(() => {
        const mock = selector.providerService as MockLlmService;
        const loop = new AgentLoopService();
        return { loop, mock };
      });
  }

  it("a person's message in a paused project is refused and no model is called", async () => {
    const session = await newSession();
    await unit.projects.pause(project.id, []);
    const api = new SessionsApiService();
    (api as any).sessions = sessions;
    (api as any).llm = { replacedSelection: (value: any) => value };
    const error = await rejection(api.sendMessage(session.sessionId, "hello"));
    expect(error).toBeInstanceOf(ProjectPausedError);
    expect(error.code).toBe(409);
    expect(error.message).toContain(
      "This project is paused. Resume it in Projects."
    );
    const history = await sessions.history(session.sessionId);
    expect(history.filter((event) => event.type === "user/message")).toEqual([]);
    expect(history.filter((event) => event.type === "request/header")).toEqual([]);
  });

  it("a turn of a goal calls no model and what was written stays", async () => {
    const { loop, mock } = await bootLoop();
    const loopBus = (loop as any).bus as EventBus;
    const stopLoopAdmission = registerProjectAdmission(loopBus, {
      projects: unit.projects,
      sessions,
    });
    try {
      mock.enqueue({ text: "should not be called", finishReason: "stop" });
      const session = await newSession();
      await unit.projects.pause(project.id, []);
      const error = await rejection(
        loop.runTurn(session.sessionId, {
          id: "goal-1",
          content: "Goal prompt",
        })
      );
      expect(error).toBeInstanceOf(ProjectPausedError);
      const history = await sessions.history(session.sessionId);
      expect(
        history.some(
          (event) =>
            event.type === "user/message" && event.payload?.id === "goal-1"
        )
      ).toBe(true);
      expect(history.filter((event) => event.type === "request/header")).toEqual([]);
      expect(history.filter((event) => event.type === "assistant/message")).toEqual([]);
      expect(mock.pendingResponses).toBe(1);
    } finally {
      stopLoopAdmission();
    }
  });

  it("a schedule keeps its message and calls no model", async () => {
    const { loop, mock } = await bootLoop();
    const loopBus = (loop as any).bus as EventBus;
    const stopLoopAdmission = registerProjectAdmission(loopBus, {
      projects: unit.projects,
      sessions,
    });
    const schedules = new ScheduleService();
    schedules.initialize(
      { sessions, agents: loop } as any,
      { adapter: "ram", alias: unit.alias, autoStart: false, now: () => NOW }
    );
    try {
      mock.enqueue({ text: "should not be called", finishReason: "stop" });
      const session = await newSession();
      await unit.projects.pause(project.id, []);
      await schedules.create({
        title: "Reminder",
        prompt: "Check the deployment.",
        timing: { kind: "at", at: NOW },
        target: { kind: "session", sessionId: session.sessionId },
      });
      const tickResult = await schedules.deliverDue(NOW, { await: true });
      expect(tickResult.delivered).toBe(1);
      const history = await sessions.history(session.sessionId);
      expect(
        history.some(
          (event) =>
            event.type === "user/message" &&
            (event.payload as any).source?.kind === "schedule"
        )
      ).toBe(true);
      expect(history.filter((event) => event.type === "request/header")).toEqual([]);
      expect(history.filter((event) => event.type === "assistant/message")).toEqual([]);
      expect(mock.pendingResponses).toBe(1);
    } finally {
      await schedules.dispose();
      stopLoopAdmission();
    }
  });

  it("a task in todo does not start and a person is told why", async () => {
    const task = await unit.tasks.create({
      title: "Waits",
      status: "todo",
      agentProfileId: worker.id,
      projectId: project.id,
      workspaceId,
    });
    await unit.projects.pause(project.id, []);
    const error = await rejection(flow.start(task.id, { by: "person" }));
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect(error.code).toBe(409);
    expect(error.message).toContain(
      "This project is paused. Resume it in Projects."
    );
    const asProgram = await flow.start(task.id, { by: "program" });
    expect(asProgram.status).toBe("todo");
    await flow.startReady();
    await drain(flow);
    expect(runs.starts()).toHaveLength(0);
  });

  it("a task at work goes on to its review", async () => {
    const task = await unit.tasks.create({
      title: "Working",
      status: "todo",
      agentProfileId: worker.id,
      projectId: project.id,
      workspaceId,
    });
    await flow.start(task.id, { by: "person" });
    expect(runs.starts()).toHaveLength(1);
    const runId = runs.starts()[0].runId!;
    await unit.projects.pause(project.id, []);
    runs.finish(runId, { status: "done", content: "Done\nSTATUS: DONE" });
    await drain(flow);
    const after = await unit.tasks.get(task.id);
    expect(after.status).toBe("in_review");
  });

  it("a message of a person to a blocked task is refused, and one of an agent waits and is told after the resume", async () => {
    const task = await unit.tasks.create({
      title: "Blocked",
      status: "todo",
      agentProfileId: worker.id,
      projectId: project.id,
      workspaceId,
    });
    await flow.start(task.id, { by: "person" });
    const runId = runs.starts()[0].runId!;
    const view = runs.views.get(runId)!;
    runs.views.set(runId, { ...view, status: "failed" });
    await unit.tasks.settle(task.id, {
      status: "blocked",
      holder: null,
      waiting: { on: "person", who: "person", why: "Failed" },
    });
    await unit.projects.pause(project.id, []);
    const refused = await rejection(
      flow.message(task.id, { author: "person", text: "from person" })
    );
    expect(refused).toBeInstanceOf(TaskTransitionError);
    expect(refused.code).toBe(409);
    expect(refused.message).toContain(
      "This project is paused. Resume it in Projects."
    );
    const waiting = await flow.message(task.id, {
      author: worker.id,
      text: "from the agent",
    });
    expect(waiting.delivered).toBe("held");
    await tick();
    expect(runs.continues()).toHaveLength(0);
    const heldRows = (await unit.tasks.wholeThread(task.id)).filter(
      (row) => row.facts?.held === waiting.row.id
    );
    expect(heldRows).toHaveLength(1);

    await unit.projects.resume(project.id);
    await flow.startReady(project.id);
    await drain(flow);
    expect(runs.continues()).toHaveLength(1);
    const prompt = runs.continues()[0].input.prompt as string;
    expect(prompt).toContain("The person asks you to go on.");
    expect(prompt).toContain("from the agent");
  });

  it("a wake of the lead passes and starts no new task", async () => {
    const lead = await newSession({
      title: "Lead",
      agentProfileId: worker.id,
      orchestration: {
        teamId: "team-1",
        worktrees: false,
        leadAgentId: worker.id,
      },
    });
    const main = await unit.tasks.create({
      title: "Main",
      status: "in_progress",
      projectId: project.id,
      workspaceId,
    });
    await unit.tasks.settle(main.id, {
      status: "in_progress",
      sessionId: lead.sessionId,
    });
    const child = await unit.tasks.create({
      title: "Child waiting",
      status: "blocked",
      projectId: project.id,
      workspaceId,
    });
    await unit.tasks.settle(child.id, {
      status: "blocked",
      holder: null,
      notice: "due",
      requesterSessionId: lead.sessionId,
      waiting: { on: "person", who: "person", why: "Needs the person" },
    });
    const ready = await unit.tasks.create({
      title: "Ready task",
      status: "todo",
      agentProfileId: worker.id,
      projectId: project.id,
      workspaceId,
    });
    await unit.tasks.settle(ready.id, {
      requesterSessionId: lead.sessionId,
    });
    await unit.projects.pause(project.id, []);
    await flow.wake(lead.sessionId);
    await drain(flow);
    expect(agents.forSession(lead.sessionId)).toHaveLength(1);
    expect(runs.starts()).toHaveLength(0);
    await flow.startReady();
    await drain(flow);
    expect(runs.starts()).toHaveLength(0);
  });

  it("a team run and a workflow are refused with 409", async () => {
    await unit.projects.pause(project.id, []);
    const agentic = new AgenticRunService();
    const teamError = await rejection(
      agentic.start({
        rootAgentId: "missing-agent",
        prompt: "Do the work",
        projectId: project.id,
      })
    );
    expect(teamError).toBeInstanceOf(ProjectPausedError);
    expect(teamError.code).toBe(409);
    const folderError = await rejection(
      agentic.start({
        rootAgentId: "missing-agent",
        prompt: "Do the work",
        workspaceId,
      })
    );
    expect(folderError).toBeInstanceOf(ProjectPausedError);
    expect(folderError.code).toBe(409);
    const workflow = await workflows.create({
      name: "Blocked workflow",
      projectId: project.id,
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "notify", kind: "notify", message: "done" },
        ],
        edges: [{ from: "trigger", to: "notify" }],
        entry: "trigger",
      },
    });
    const workflowError = await rejection(
      workflows.run(workflow.id, { wait: false })
    );
    expect(workflowError).toBeInstanceOf(ProjectPausedError);
    expect(workflowError.code).toBe(409);
  });

  it("a workflow at work goes on to its end after the pause", async () => {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "pause", kind: "command", command: "hold", message: "pause" },
        {
          id: "agent",
          kind: "agent",
          agentId: "agent-1",
          prompt: "After the pause",
          provider: "mock",
          model: "mock-model",
        },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "pause" },
        { from: "pause", to: "agent" },
        { from: "agent", to: "notify" },
      ],
      entry: "trigger",
    };
    const workflow = await workflows.create({
      name: "Goes on",
      projectId: project.id,
      document,
    });
    const commands = new Map<string, () => Promise<unknown>>();
    commands.set("hold", async () => {
      await unit.projects.pause(project.id, []);
      return "paused";
    });
    const llm = stubLlm("after pause");
    const cost = stubCost();
    const ran = await workflows.run(
      workflow.id,
      { wait: true },
      {
        llm,
        cost,
        commands,
        resolveAgent: (id) => ({ id, provider: "mock", model: "mock-model" }),
      }
    );
    expect(ran.status).toBe("succeeded");
    expect(ran.output).toContain("after pause");
    expect((await unit.projects.get(project.id)).pausedAt).toBeDefined();
  });

  it("an answer to a workflow that waits is refused while paused and taken after", async () => {
    const document: WorkflowDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "human", kind: "human", options: ["approve", "reject"] },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "human" },
        { from: "human", to: "notify" },
      ],
      entry: "trigger",
    };
    const workflow = await workflows.create({
      name: "Waits",
      projectId: project.id,
      document,
    });
    const cost = stubCost();
    const waiting = await workflows.run(
      workflow.id,
      { input: "go" },
      { cost }
    );
    expect(waiting.status).toBe("awaiting_human");
    await unit.projects.pause(project.id, []);
    const refused = await rejection(
      workflows.resume(
        waiting.id,
        { decision: "approve" },
        { cost }
      )
    );
    expect(refused).toBeInstanceOf(ProjectPausedError);
    expect(refused.code).toBe(409);
    await unit.projects.resume(project.id);
    const taken = await workflows.resume(
      waiting.id,
      { decision: "approve" },
      { cost }
    );
    expect(taken.status).toBe("succeeded");
  });

  it("archived starts nothing", async () => {
    const session = await newSession();
    const task = await unit.tasks.create({
      title: "Archived task",
      status: "todo",
      agentProfileId: worker.id,
      projectId: project.id,
      workspaceId,
    });
    await unit.projects.archive(project.id);
    expect(await unit.projects.stopped({ projectId: project.id })).toEqual({
      projectId: project.id,
      name: "Alpha",
      reason: "archived",
    });
    const api = new SessionsApiService();
    (api as any).sessions = sessions;
    (api as any).llm = { replacedSelection: (value: any) => value };
    const messageError = await rejection(
      api.sendMessage(session.sessionId, "hello")
    );
    expect(messageError).toBeInstanceOf(ProjectPausedError);
    expect(messageError.code).toBe(409);
    expect(messageError.message).toContain(
      "This project is archived. Restore it in Projects."
    );
    const taskError = await rejection(flow.start(task.id, { by: "person" }));
    expect(taskError).toBeInstanceOf(TaskTransitionError);
    expect(taskError.code).toBe(409);
    expect(taskError.message).toContain(
      "This project is archived. Restore it in Projects."
    );
    const agentic = new AgenticRunService();
    const runError = await rejection(
      agentic.start({
        rootAgentId: "missing-agent",
        prompt: "Do the work",
        projectId: project.id,
      })
    );
    expect(runError).toBeInstanceOf(ProjectPausedError);
    expect(runError.code).toBe(409);
  });
});
