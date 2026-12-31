import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { runWithDeviceOrigin } from "../../../../src/backend/core/context/device-origin";
import { WORKSPACE_SESSION_DELETED_CHANNEL } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { TaskCodeTool } from "../../../../src/backend/core/tools/builtin/task.tools";
import { Task } from "../../../../src/backend/core/task/models";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { AgentHierarchyService } from "../../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { SessionNotFoundError } from "../../../../src/shared/errors";
import { agentCallNames } from "../../../../src/shared/agents";
import type { TaskDelivery } from "../../../../src/backend/core/task/delivery";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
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

  async listSessions() {
    return [...this.sessions.values()];
  }

  remove(id: string): void {
    this.sessions.delete(id);
    this.events.delete(id);
    this.turnRunning.delete(id);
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
  isDeleting = (): boolean => false;
  cancelRunningTurns = (): void => undefined;
}

class FakeRuns {
  calls: RunCall[] = [];
  views = new Map<string, AgenticRunView>();
  listeners = new Set<(view: AgenticRunView) => void>();
  counter = 0;

  constructor(private readonly sessions: FakeSessions) {}

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.calls.push({ kind: "start", runId, taskId: request.taskId, request });
    await this.sessions.createSession({
      sessionId: runId,
      title: String(request.label ?? runId),
      model: "mock-model",
      status: "active",
      origin: "agentic",
      agentProfileId: request.rootAgentId,
      ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}),
      ...(request.parentSessionId ? { parentSessionId: request.parentSessionId } : {}),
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
      ...(request.role ? { role: request.role } : {}),
      turn: 1,
    } as AgenticRunView;
    this.views.set(runId, view);
    return view;
  }

  async continueRun(runId: string, input: Record<string, any>) {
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

  reviews(taskId?: string): RunCall[] {
    return this.starts().filter(
      (call) =>
        call.request?.role === "review" &&
        (taskId === undefined || call.taskId === taskId)
    );
  }

  workStarts(taskId?: string): RunCall[] {
    return this.starts().filter(
      (call) =>
        call.request?.role !== "review" &&
        (taskId === undefined || call.taskId === taskId)
    );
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

  constructor(
    private readonly sessions: FakeSessions,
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
    if (options.inputGuard && !(await options.inputGuard(message))) {
      return { cancelled: true };
    }
    await this.sessions.append(sessionId, "user/message", message);
    this.sessions.turnRunning.add(sessionId);
    options.onInputCommitted?.();
    return { cancelled: false };
  }

  async endTurn(sessionId: string) {
    this.sessions.turnRunning.delete(sessionId);
    await this.bus.dispatch(SESSION_LIVE_CHANNEL, { sessionId });
  }
}

class FakeDelivery implements TaskDelivery {
  opens: Array<{ taskId: string; workspaceId: string; from?: string }> = [];
  merges: Array<Record<string, any>> = [];
  closes: Array<Record<string, any>> = [];
  counter = 0;

  async present(): Promise<boolean> {
    return true;
  }

  async head(): Promise<string> {
    return "head-1";
  }

  async summary() {
    return { commits: 1, files: [{ path: "a.txt", added: 1, removed: 0 }] };
  }

  async available() {
    return { ok: true, branch: "main" };
  }

  async open(request: { taskId: string; workspaceId: string; from?: string }) {
    this.opens.push({ ...request });
    this.counter += 1;
    return {
      path: `/wt/${request.taskId}-${this.counter}`,
      branch: `wt/task-${request.taskId.slice(0, 8)}-${this.counter}`,
      base: request.from ?? "main",
      baseCommit: `base-${this.counter}`,
      workspaceId: `wt-ws-${this.counter}`,
    };
  }

  async start(worktree: { branch: string }): Promise<string> {
    return `start-${worktree.branch}`;
  }

  async commitAll() {
    return { committed: false };
  }

  async snapshot(): Promise<string> {
    return "tree-1";
  }

  async changes() {
    return {
      patch: "diff --git a/a.txt b/a.txt\n+a\n",
      stat: "1 file changed",
      files: ["a.txt"],
      empty: false,
      bytes: 34,
    };
  }

  async merge(request: Record<string, any>) {
    this.merges.push({ ...request });
    return { ok: true as const, commit: `merge-${this.merges.length}` };
  }

  async close(worktree: { path: string }, workspaceId: string, options?: { keepBranch?: true }) {
    this.closes.push({
      path: worktree.path,
      workspaceId,
      ...(options?.keepBranch ? { keepBranch: true } : {}),
    });
    return { removed: true };
  }
}

class FakeChecks {
  async resolve() {
    return { workspaceId: "", source: "none", setupMinutes: 30, checks: [] };
  }

  async setup() {
    return undefined;
  }

  async run() {
    return [];
  }

  async approveFile() {
    return this.resolve();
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

describe("an agent asks for a change of code", () => {
  let unit: ScopingUnit;
  let sessions: FakeSessions;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let runs: FakeRuns;
  let agents: FakeAgents;
  let delivery: FakeDelivery;
  let checks: FakeChecks;
  let flow: TaskFlowService;
  let stops: Array<() => void>;
  let archived: Set<string>;
  let workspaceId: string;
  let lead: { id: string; name: string };
  let worker: { id: string; name: string };
  let leaf: { id: string; name: string };
  let reviewer: { id: string; name: string };
  let solo: { id: string; name: string };
  let counters = 0;
  let projectStop: { reason: "paused" | "archived" } | undefined;

  const depsOf = () => ({
    tasks: unit.tasks,
    runs: runs as any,
    profiles: {
      getStored: (id: string, ...args: any[]) => (profiles.getStored as any)(id, ...args),
      displayName: async (id: string, ...args: any[]) =>
        (profiles.displayName as any)(id, ...args),
      runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
        (profiles.runtimeForRun as any)(id, place, ...args),
      list: async (...args: any[]) => (profiles.list as any)(...args),
    } as any,
    permissions: {
      approveAgentStart: async (mode: string | undefined, approve?: () => Promise<unknown>) => {
        if ((mode === "auto" || mode === "full") && approve) await approve();
      },
    } as any,
    sessions: sessions as any,
    agents: agents as any,
    bus,
    hierarchies,
    checks: checks as any,
    projects: {
      stopped: async () => projectStop,
      stoppedIds: async () => new Set<string>(),
    } as any,
    archived: (sessionId: string) => archived.has(sessionId),
  });

  function initializeFlow(withDelivery = true): TaskFlowService {
    const service = new TaskFlowService();
    stops.push(service.initialize(depsOf() as any));
    if (withDelivery) {
      const dispose = service.useDelivery(delivery);
      stops.push(dispose);
    }
    return service;
  }

  beforeEach(async () => {
    counters = 0;
    projectStop = undefined;
    unit = await bootScopingUnit("harness-task-code-ask");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    hierarchies = new AgentHierarchyService();
    hierarchies.initialize({ profiles });
    workspaceId = await unit.newWorkspace("Code ask workspace");
    sessions = new FakeSessions();
    bus = Service.get<EventBus>("harness-event-bus");
    archived = new Set();
    lead = await newAgent("Lead Agent");
    worker = await newAgent("Worker One");
    leaf = await newAgent("Leaf One");
    reviewer = await newAgent("Reviewer One");
    solo = await newAgent("Solo One");
    runs = new FakeRuns(sessions);
    agents = new FakeAgents(sessions, bus);
    delivery = new FakeDelivery();
    checks = new FakeChecks();
    stops = [];
    flow = initializeFlow();
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
  });

  afterEach(async () => {
    while (stops.length) stops.pop()!();
    await unit.dispose();
  });

  async function newAgent(name: string) {
    const created = await profiles.create({
      name,
      persona: `The ${name}.`,
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    return { id: created.id, name };
  }

  async function makeTeam(options: Record<string, any> = {}) {
    const created = await hierarchies.create({
      name: `Team ${++counters}`,
      rootAgentId: lead.id,
      reviewerAgentId: reviewer.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
        { agentProfileId: leaf.id, parentAgentProfileId: worker.id },
      ],
      ...options,
    });
    return created.id;
  }

  async function openMain(agentId: string, extra: Record<string, any> = {}) {
    const sessionId = `main-${++counters}`;
    await sessions.createSession({
      sessionId,
      title: "Person",
      model: "mock-model",
      status: "active",
      agentProfileId: agentId,
      agentMain: true,
      workspaceId,
      ...extra,
    });
    return sessions.getSession(sessionId);
  }

  async function drain(): Promise<void> {
    for (let round = 0; round < 160; round += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      const queues = flow as unknown as {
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
        return;
      }
    }
    throw new Error("the flow never settled");
  }

  async function waitUntil(check: () => Promise<boolean> | boolean) {
    for (let attempt = 0; attempt < 600; attempt += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error("condition never held");
  }

  async function talk(
    sessionId: string,
    agentId: string,
    text: string,
    extra: Record<string, any> = {}
  ) {
    const asked = await flow.talk(
      { sessionId },
      { agentProfileId: agentId, text, ...extra }
    );
    await drain();
    const task = await unit.tasks.get(asked.taskId);
    const run = runs.starts().find((call) => call.taskId === task.id)!;
    return { taskId: asked.taskId, task, runId: run.runId! };
  }

  async function askCode(sessionId: string, request: Record<string, any>) {
    const answer = await flow.askCode({ sessionId }, request as any);
    await drain();
    return { ...answer, task: await unit.tasks.get(answer.taskId) };
  }

  async function workRunOf(taskId: string): Promise<string> {
    await waitUntil(() => runs.workStarts(taskId).length > 0);
    return runs.workStarts(taskId).at(-1)!.runId!;
  }

  async function finishRun(runId: string, content: string) {
    runs.finish(runId, { status: "done", content });
    await drain();
  }

  async function approveByReviewer(taskId: string) {
    await waitUntil(() => runs.reviews(taskId).length > 0);
    await finishRun(runs.reviews(taskId).at(-1)!.runId!, "Looks good.\nVERDICT: APPROVE");
  }

  it("a talk asks for code and rests until the merge", async () => {
    const teamId = await makeTeam();
    const main = await openMain(lead.id);
    const asked = await talk(main.sessionId, worker.id, "Implement feature X");
    const card = await askCode(asked.runId, {
      title: "Feature X",
      description: "Add feature X.",
      acceptance: ["X works"],
    });
    expect(card.existing).toBe(false);
    expect(card.agentId).toBe(worker.id);
    expect(card.task.kind).toBe("code");
    expect(card.task.priority).toBe("medium");
    expect(card.task.source).toBe("local");
    expect(card.task.requesterSessionId).toBe(asked.runId);
    expect(card.task.agentProfileId).toBe(worker.id);
    expect(card.task.teamId).toBe(teamId);
    expect(card.task.worktrees).toBe(true);
    expect(card.task.acceptance).toEqual(["X works"]);
    expect(card.task.parentId).toBeUndefined();
    const work = runs.workStarts(card.taskId).at(-1)!;
    expect(work.request?.parentSessionId).toBe(asked.runId);
    expect(work.request?.workspaceId).not.toBe(workspaceId);
    // The talk ends its turn and rests while the card runs.
    await finishRun(asked.runId, "I asked for the card.");
    const rested = await unit.tasks.get(asked.taskId);
    expect(rested.status).toBe("in_progress");
    expect(rested.attempts ?? 0).toBe(0);
    expect(rested.holder).toBeUndefined();
    expect(runs.continues().filter((call) => call.runId === asked.runId)).toHaveLength(0);
    expect(agents.calls.filter((call) => call.sessionId === main.sessionId)).toHaveLength(0);
    // The card is checked, reviewed and approved by the person.
    await finishRun(work.runId!, "Done.\nSTATUS: DONE");
    await approveByReviewer(card.taskId);
    expect((await unit.tasks.get(card.taskId)).status).toBe("in_review");
    await flow.approve(card.taskId, { by: "person" });
    await drain();
    expect((await unit.tasks.get(card.taskId)).status).toBe("done");
    const woken = runs.continues().filter((call) => call.runId === asked.runId);
    expect(woken).toHaveLength(1);
    expect(String(woken[0].input?.prompt)).toContain(`- Feature X [${card.taskId}]: DONE`);
    // The talk answers and the main conversation is woken once.
    await finishRun(asked.runId, "Feature X is merged.");
    const mainWakes = agents.calls.filter((call) => call.sessionId === main.sessionId);
    expect(mainWakes).toHaveLength(1);
    expect(mainWakes[0].content).toContain("Feature X is merged.");
    expect(mainWakes[0].source).toEqual({ kind: "consult", taskId: asked.taskId });
  });

  it("who may ask for code", async () => {
    const teamId = await makeTeam();
    const cases = [
      { name: "root", agent: lead, allowed: true },
      { name: "middle", agent: worker, allowed: true },
      { name: "leaf", agent: leaf, allowed: false },
      { name: "no team", agent: solo, allowed: false },
    ];
    const codes = async () => (await unit.tasks.list({ kinds: ["code"] })).length;
    for (const entry of cases) {
      const main = await openMain(entry.agent.id);
      if (entry.allowed) {
        const answer = await flow.askCode(
          { sessionId: main.sessionId },
          { title: `Ask from ${entry.name}`, description: "Change it." }
        );
        expect(answer.agentId).toBe(entry.agent.id);
        expect((await unit.tasks.get(answer.taskId)).kind).toBe("code");
      } else {
        const before = await codes();
        const error = await rejection(
          flow.askCode(
            { sessionId: main.sessionId },
            { title: `Ask from ${entry.name}`, description: "Change it." }
          )
        );
        expect((error as Error).message).toContain(
          "You may not ask for code. Tell who asked you what has to change."
        );
        expect(await codes()).toBe(before);
      }
    }
    await profiles.update(leaf.id, { askCode: true });
    await profiles.update(lead.id, { askCode: false });
    const leafMain = await openMain(leaf.id);
    const allowed = await flow.askCode(
      { sessionId: leafMain.sessionId },
      { title: "Leaf asks", description: "Do it." }
    );
    expect((await unit.tasks.get(allowed.taskId)).agentProfileId).toBe(leaf.id);
    const leadMain = await openMain(lead.id);
    const beforeLead = await codes();
    const refused = await rejection(
      flow.askCode(
        { sessionId: leadMain.sessionId },
        { title: "Lead asks", description: "Do it." }
      )
    );
    expect((refused as Error).message).toContain(
      "You may not ask for code. Tell who asked you what has to change."
    );
    expect(await codes()).toBe(beforeLead);
    const leadChat = `orchestration-${++counters}`;
    await sessions.createSession({
      sessionId: leadChat,
      title: "Lead chat",
      model: "mock-model",
      agentProfileId: lead.id,
      workspaceId,
      status: "active",
      orchestration: { teamId, worktrees: true },
    });
    const callNames = agentCallNames(await profiles.list());
    const beforePlan = await codes();
    const planError = await rejection(
      flow.plan(
        { sessionId: leadChat },
        {
          main: { title: "Main", description: "Main work." },
          tasks: [
            {
              key: "a",
              title: "Code change",
              description: "Change the code.",
              agent: callNames.get(worker.id)!,
              kind: "code",
            },
          ],
        }
      )
    );
    expect((planError as Error).message).toContain(
      "You may not ask for code: the person turned it off for this agent."
    );
    expect(await codes()).toBe(beforePlan);
  });

  it("a subtask under a card, else a main task that waits for the person", async () => {
    const teamId = await makeTeam({ approveSubtasks: "reviewer", approveMain: "person" });
    const parentRunId = "parent-run-1";
    const createdParent = await unit.tasks.create({
      title: "Parent card",
      status: "in_progress",
      kind: "code",
      workspaceId,
      agentProfileId: lead.id,
    });
    const parent = await unit.tasks.settle(createdParent.id, {
      teamId,
      worktrees: true,
      sessionId: parentRunId,
    });
    await sessions.createSession({
      sessionId: parentRunId,
      title: "Parent card",
      model: "mock-model",
      status: "active",
      origin: "agentic",
      taskId: parent.id,
      agentProfileId: lead.id,
      workspaceId,
    });
    const asked = await talk(parentRunId, worker.id, "Ask for a change");
    const sub = await askCode(asked.runId, {
      title: "Sub change",
      description: "Change the code.",
    });
    const subTask = await unit.tasks.get(sub.taskId);
    expect(subTask.parentId).toBe(parent.id);
    expect(subTask.teamId).toBe(teamId);
    expect(subTask.worktrees).toBe(true);
    const subWork = await workRunOf(sub.taskId);
    await finishRun(subWork, "Done.\nSTATUS: DONE");
    await approveByReviewer(sub.taskId);
    const merged = await unit.tasks.get(sub.taskId);
    expect(merged.status).toBe("done");
    expect(delivery.merges).toHaveLength(1);
    expect(delivery.merges[0]!.into).toBe((await unit.tasks.get(parent.id)).worktree?.branch ?? delivery.merges[0]!.into);
    // A card asked from a main conversation is a main task and waits for the person.
    const main = await openMain(lead.id);
    const mainCard = await askCode(main.sessionId, {
      title: "Main change",
      description: "Change it.",
      agentProfileId: worker.id,
    });
    expect((await unit.tasks.get(mainCard.taskId)).parentId).toBeUndefined();
    const mainWork = await workRunOf(mainCard.taskId);
    await finishRun(mainWork, "Done.\nSTATUS: DONE");
    await approveByReviewer(mainCard.taskId);
    const waiting = await unit.tasks.get(mainCard.taskId);
    expect(waiting.status).toBe("in_review");
    expect(waiting.waiting?.on).toBe("person");
    expect(delivery.merges).toHaveLength(1);
    await flow.approve(mainCard.taskId, { by: "person" });
    await drain();
    expect((await unit.tasks.get(mainCard.taskId)).status).toBe("done");
    expect(delivery.merges).toHaveLength(2);
  });

  it("who asked is woken once, or nobody", async () => {
    await makeTeam();
    // Merged: one wake.
    const mergedMain = await openMain(lead.id);
    const mergedTalk = await talk(mergedMain.sessionId, worker.id, "Merged question");
    const mergedCard = await askCode(mergedTalk.runId, {
      title: "Merged change",
      description: "Do it.",
    });
    await finishRun(mergedTalk.runId, "Resting.");
    await finishRun(await workRunOf(mergedCard.taskId), "Done.\nSTATUS: DONE");
    await approveByReviewer(mergedCard.taskId);
    await flow.approve(mergedCard.taskId, { by: "person" });
    await drain();
    await drain();
    expect(runs.continues().filter((call) => call.runId === mergedTalk.runId)).toHaveLength(1);
    // Cancelled: one wake.
    const cancelledTalk = await talk(mergedMain.sessionId, worker.id, "Cancelled question");
    const cancelledCard = await askCode(cancelledTalk.runId, {
      title: "Cancelled change",
      description: "Do it.",
    });
    await finishRun(cancelledTalk.runId, "Resting.");
    await flow.cancel(cancelledCard.taskId, { by: "person" });
    await drain();
    const cancelledWakes = runs.continues().filter((call) => call.runId === cancelledTalk.runId);
    expect(cancelledWakes).toHaveLength(1);
    expect(String(cancelledWakes[0].input?.prompt)).toContain("CANCELLED");
    // Blocked: wakes at once.
    const blockedTalk = await talk(mergedMain.sessionId, worker.id, "Blocked question");
    const blockedCard = await askCode(blockedTalk.runId, {
      title: "Blocked change",
      description: "Do it.",
    });
    await finishRun(blockedTalk.runId, "Resting.");
    await finishRun(await workRunOf(blockedCard.taskId), "STATUS: BLOCKED - missing secret");
    const blockedWakes = runs.continues().filter((call) => call.runId === blockedTalk.runId);
    expect(blockedWakes).toHaveLength(1);
    expect(String(blockedWakes[0].input?.prompt)).toContain("BLOCKED - missing secret");
    // Deleted: nobody is woken.
    const deletedMain = await openMain(lead.id);
    const deletedCard = await askCode(deletedMain.sessionId, {
      title: "Deleted change",
      description: "Do it.",
    });
    sessions.remove(deletedMain.sessionId);
    await flow.cancel(deletedCard.taskId, { by: "person" });
    await drain();
    expect(
      agents.calls.filter((call) => call.sessionId === deletedMain.sessionId)
    ).toHaveLength(0);
    expect((await unit.tasks.get(deletedCard.taskId)).notice).toBe("sent");
    // Archived: nobody is woken.
    const archivedMain = await openMain(lead.id);
    const archivedCard = await askCode(archivedMain.sessionId, {
      title: "Archived change",
      description: "Do it.",
    });
    archived.add(archivedMain.sessionId);
    await flow.cancel(archivedCard.taskId, { by: "person" });
    await drain();
    expect(
      agents.calls.filter((call) => call.sessionId === archivedMain.sessionId)
    ).toHaveLength(0);
    expect((await unit.tasks.get(archivedCard.taskId)).notice).toBe("sent");
    // Deleting the main conversation that asked leaves its card open, and its end wakes nobody.
    const askedMain = await openMain(lead.id);
    const mainCard = await askCode(askedMain.sessionId, {
      title: "Main deleted card",
      description: "Do it.",
    });
    await finishRun(await workRunOf(mainCard.taskId), "Done.\nSTATUS: DONE");
    await approveByReviewer(mainCard.taskId);
    sessions.remove(askedMain.sessionId);
    await bus.dispatch(WORKSPACE_SESSION_DELETED_CHANNEL, {
      sessionId: askedMain.sessionId,
    });
    await drain();
    expect((await unit.tasks.get(mainCard.taskId)).status).toBe("in_review");
    await flow.approve(mainCard.taskId, { by: "person" });
    await drain();
    const mainEnded = await unit.tasks.get(mainCard.taskId);
    expect(mainEnded.status).toBe("done");
    expect(mainEnded.notice).toBe("sent");
    expect(
      agents.calls.filter((call) => call.sessionId === askedMain.sessionId)
    ).toHaveLength(0);
    // Deleting the talk that asked cancels the talk, leaves the card open, and its end wakes nobody.
    const talkMain = await openMain(lead.id);
    const askingTalk = await talk(talkMain.sessionId, worker.id, "Talk to delete");
    const talkCard = await askCode(askingTalk.runId, {
      title: "Talk deleted card",
      description: "Do it.",
    });
    const talkWork = await workRunOf(talkCard.taskId);
    sessions.remove(askingTalk.runId);
    await bus.dispatch(WORKSPACE_SESSION_DELETED_CHANNEL, {
      sessionId: askingTalk.runId,
    });
    await drain();
    expect((await unit.tasks.get(askingTalk.taskId)).status).toBe("cancelled");
    expect((await unit.tasks.get(talkCard.taskId)).status).toBe("in_progress");
    await finishRun(talkWork, "Done.\nSTATUS: DONE");
    await approveByReviewer(talkCard.taskId);
    await flow.approve(talkCard.taskId, { by: "person" });
    await drain();
    const talkEnded = await unit.tasks.get(talkCard.taskId);
    expect(talkEnded.status).toBe("done");
    expect(talkEnded.notice).toBe("sent");
    expect(runs.continues().filter((call) => call.runId === askingTalk.runId)).toHaveLength(0);
    expect(agents.calls.filter((call) => call.sessionId === talkMain.sessionId)).toHaveLength(0);
  });

  it("after a Stop a card that ends later wakes nobody, until the person writes again", async () => {
    await makeTeam();
    const main = await openMain(lead.id);
    const stoppedCard = await askCode(main.sessionId, {
      title: "Stopped card",
      description: "Do it.",
    });
    await flow.conversationClosed(main.sessionId, { stop: true });
    await drain();
    expect((await unit.tasks.get(stoppedCard.taskId)).quiet).toBe(true);
    await finishRun(await workRunOf(stoppedCard.taskId), "Done.\nSTATUS: DONE");
    await approveByReviewer(stoppedCard.taskId);
    await flow.approve(stoppedCard.taskId, { by: "person" });
    await drain();
    const ended = await unit.tasks.get(stoppedCard.taskId);
    expect(ended.status).toBe("done");
    expect(ended.notice).toBe("sent");
    expect(agents.calls.filter((call) => call.sessionId === main.sessionId)).toHaveLength(0);

    // The person writes again: the still-open card is told again.
    const openCard = await askCode(main.sessionId, {
      title: "Open card",
      description: "Do it.",
    });
    await flow.conversationClosed(main.sessionId, { stop: true });
    await drain();
    expect((await unit.tasks.get(openCard.taskId)).quiet).toBe(true);
    const message = { id: `person-${++counters}`, role: "user", content: "Go on" };
    await sessions.append(main.sessionId, "user/message", message);
    await bus.dispatch(SESSION_EVENT_CHANNEL, {
      sessionId: main.sessionId,
      type: "user/message",
      payload: message,
    });
    await drain();
    expect((await unit.tasks.get(openCard.taskId)).quiet).toBeUndefined();
    await finishRun(await workRunOf(openCard.taskId), "Done.\nSTATUS: DONE");
    await approveByReviewer(openCard.taskId);
    await flow.approve(openCard.taskId, { by: "person" });
    await drain();
    const wakes = agents.calls.filter((call) => call.sessionId === main.sessionId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(`- Open card [${openCard.taskId}]: DONE`);

    // Over a restart the quiet card still wakes nobody.
    await agents.endTurn(main.sessionId);
    const restartCard = await askCode(main.sessionId, {
      title: "Restart card",
      description: "Do it.",
    });
    await flow.conversationClosed(main.sessionId, { stop: true });
    await drain();
    while (stops.length) stops.pop()!();
    flow = initializeFlow();
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
    await flow.recover();
    await finishRun(await workRunOf(restartCard.taskId), "Done.\nSTATUS: DONE");
    await approveByReviewer(restartCard.taskId);
    await flow.approve(restartCard.taskId, { by: "person" });
    await drain();
    expect((await unit.tasks.get(restartCard.taskId)).status).toBe("done");
    expect(
      agents.calls.filter((call) => call.sessionId === main.sessionId)
    ).toHaveLength(1);

    // A due notice that raced the Stop with quiet already set wakes nobody.
    const racedMain = await openMain(lead.id);
    const racedCard = await askCode(racedMain.sessionId, {
      title: "Raced card",
      description: "Do it.",
    });
    await unit.tasks.settle(racedCard.taskId, {
      waiting: { on: "person", who: "person", why: "Waiting" },
      notice: "due",
    });
    await unit.tasks.settle(racedCard.taskId, { quiet: true });
    expect((await unit.tasks.get(racedCard.taskId)).notice).toBe("sent");
    const repo = (unit.tasks as any).tasks();
    const racedRow = await repo.read(racedCard.taskId);
    await repo.update(new Task({ ...racedRow, notice: "due", quiet: true }));
    expect((await unit.tasks.get(racedCard.taskId)).notice).toBe("due");
    await flow.wake(racedMain.sessionId);
    await drain();
    expect((await unit.tasks.get(racedCard.taskId)).notice).toBe("sent");
    expect(
      agents.calls.filter((call) => call.sessionId === racedMain.sessionId)
    ).toHaveLength(0);

    // A lead stopped still wakes for the subtask that ends.
    const teamId = await makeTeam({ approveSubtasks: "reviewer" });
    const leadChat = `lead-${++counters}`;
    await sessions.createSession({
      sessionId: leadChat,
      title: "Lead chat",
      model: "mock-model",
      agentProfileId: lead.id,
      workspaceId,
      status: "active",
      orchestration: { teamId, worktrees: true },
    });
    const leadMain = await unit.tasks.create({
      title: "Lead main",
      description: "Lead the work.",
      status: "in_progress",
      kind: "code",
      workspaceId,
      agentProfileId: lead.id,
    });
    await unit.tasks.settle(leadMain.id, { teamId, worktrees: true, sessionId: leadChat });
    const createdLeadCard = await unit.tasks.create({
      title: "Lead card",
      description: "Do it.",
      status: "todo",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
      parentId: leadMain.id,
    });
    const leadCard = {
      taskId: createdLeadCard.id,
      task: await unit.tasks.settle(createdLeadCard.id, {
        teamId,
        worktrees: true,
        requesterSessionId: leadChat,
      }),
    };
    await flow.conversationClosed(leadChat, { stop: true });
    await drain();
    expect((await unit.tasks.get(leadCard.taskId)).quiet).toBeUndefined();
    await flow.start(leadCard.taskId, { by: "program" });
    await drain();
    await finishRun(await workRunOf(leadCard.taskId), "Done.\nSTATUS: DONE");
    await approveByReviewer(leadCard.taskId);
    await drain();
    expect((await unit.tasks.get(leadCard.taskId)).status).toBe("done");
    const leadWakes = agents.calls.filter((call) => call.sessionId === leadChat);
    expect(leadWakes).toHaveLength(1);
    expect(leadWakes[0].content).toContain(`- Lead card [${leadCard.taskId}]: DONE`);
  });

  it("a card that waits for its pull request holds back no answer of a talk", async () => {
    await makeTeam();
    const main = await openMain(lead.id);
    const card = await askCode(main.sessionId, {
      title: "Big change",
      description: "Change it.",
    });
    await unit.tasks.settle(card.taskId, {
      status: "in_progress",
      waiting: { on: "external", who: "pull-request", why: "Waiting for the pull request" },
    });
    const question = await talk(main.sessionId, worker.id, "Quick question");
    await finishRun(question.runId, "The answer.");
    const wakes = agents.calls.filter((call) => call.sessionId === main.sessionId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("The answer.");
  });

  it("the same title is one, and what refuses a talk refuses it", async () => {
    const teamId = await makeTeam();
    const codes = async () => (await unit.tasks.list({ kinds: ["code"] })).length;
    const main = await openMain(lead.id);
    const first = await askCode(main.sessionId, {
      title: "One change",
      description: "Do it.",
      agentProfileId: worker.id,
    });
    const second = await flow.askCode(
      { sessionId: main.sessionId },
      { title: "One change", description: "Do it." }
    );
    expect(second.existing).toBe(true);
    expect(second.taskId).toBe(first.taskId);
    const another = await flow.askCode(
      { sessionId: main.sessionId },
      { title: "Another change", description: "Do it." }
    );
    expect(another.existing).toBe(false);
    expect(another.taskId).not.toBe(first.taskId);
    // The same title with another agent answers the stored card and its stored agent.
    const sameWithLeaf = await flow.askCode(
      { sessionId: main.sessionId },
      { title: "One change", description: "Do it.", agentProfileId: leaf.id }
    );
    expect(sameWithLeaf.existing).toBe(true);
    expect(sameWithLeaf.taskId).toBe(first.taskId);
    expect(sameWithLeaf.agentId).toBe(worker.id);
    const empty = await rejection(
      flow.askCode({ sessionId: main.sessionId }, { title: "  ", description: "Do it." })
    );
    expect((empty as Error).message).toContain("title");
    // An ordinary conversation is refused.
    const ordinaryId = `ordinary-${++counters}`;
    await sessions.createSession({
      sessionId: ordinaryId,
      title: "Ordinary",
      model: "mock-model",
      status: "active",
      agentProfileId: lead.id,
      workspaceId,
    });
    const ordinary = await rejection(
      flow.askCode({ sessionId: ordinaryId }, { title: "Ordinary ask", description: "Do it." })
    );
    expect((ordinary as Error).message).toContain(
      "Only an agent in a conversation of its own or in a talk may ask for code this way."
    );
    // An answer-only talk is refused.
    const answerOnly = await talk(main.sessionId, worker.id, "Only answer", { answerOnly: true });
    const refused = await rejection(
      flow.askCode(
        { sessionId: answerOnly.runId },
        { title: "Answer only ask", description: "Do it." }
      )
    );
    expect((refused as Error).message).toContain(
      "You were asked a question: answer it, and ask nobody"
    );
    // A closed conversation is refused.
    const closedMain = await openMain(lead.id);
    sessions.remove(closedMain.sessionId);
    const gone = await rejection(
      flow.askCode({ sessionId: closedMain.sessionId }, { title: "Gone ask", description: "Do it." })
    );
    expect((gone as Error).message).toContain("This conversation is closed");
    // An agent outside the reach is refused with who may be asked.
    const callNames = agentCallNames(await profiles.list());
    const reachMain = await openMain(lead.id);
    const outside = await rejection(
      flow.askCode(
        { sessionId: reachMain.sessionId },
        { title: "Outside ask", description: "Do it.", agentProfileId: solo.id }
      )
    );
    expect((outside as Error).message).toContain(
      `You may ask: ${[worker, leaf].map((entry) => callNames.get(entry.id)).join(", ")}, or yourself.`
    );
    // A paused doer is refused with the pause text and stores nothing.
    await profiles.pause(worker.id, "resting");
    const beforePaused = await codes();
    const paused = await rejection(
      flow.askCode(
        { sessionId: reachMain.sessionId },
        { title: "Paused ask", description: "Do it.", agentProfileId: worker.id }
      )
    );
    expect((paused as Error).message).toContain("Worker One is paused: resting");
    expect(await codes()).toBe(beforePaused);
    await profiles.resume(worker.id);
    // A paused project is refused as a talk is and stores nothing.
    projectStop = { reason: "paused" };
    const beforeProject = await codes();
    const project = await rejection(
      flow.askCode(
        { sessionId: reachMain.sessionId },
        { title: "Project ask", description: "Do it." }
      )
    );
    expect((project as Error).message).toContain(
      "This project is paused. Resume it in Projects."
    );
    expect(await codes()).toBe(beforeProject);
    projectStop = undefined;
    // A limited device is refused by the tool and stores nothing.
    const beforeDevice = await codes();
    const tool = new TaskCodeTool({
      flow: () => flow,
      tasks: () => unit.tasks,
      sessions: sessions as any,
    });
    const device = await runWithDeviceOrigin(true, () =>
      tool.execute(
        { title: "Device ask", description: "Do it." },
        { sessionId: reachMain.sessionId } as any
      )
    );
    expect(device.isError).toBe(true);
    expect(device.content).toBe(
      "A device with limited access cannot divide or change the work of a team."
    );
    expect(await codes()).toBe(beforeDevice);
    expect(teamId).toBeTruthy();
  });

  it("with no agent named it is done by who asked, in its own folder, and its main conversation can be used meanwhile", async () => {
    const teamId = await makeTeam();
    const main = await openMain(lead.id);
    const card = await askCode(main.sessionId, {
      title: "Own change",
      description: "Change it.",
    });
    const task = await unit.tasks.get(card.taskId);
    expect(task.agentProfileId).toBe(lead.id);
    expect(task.teamId).toBe(teamId);
    expect(task.worktrees).toBe(true);
    const work = runs.workStarts(card.taskId).at(-1)!;
    expect(work.request?.rootAgentId).toBe(lead.id);
    expect(work.request?.parentSessionId).toBe(main.sessionId);
    expect(work.request?.workspaceId).not.toBe(workspaceId);
    // The main conversation is not blocked while the card runs.
    const turn = await agents.runTurn(main.sessionId, {
      id: `person-${++counters}`,
      content: "Still here?",
    });
    expect(turn.cancelled).toBe(false);
    expect((await unit.tasks.get(card.taskId)).status).toBe("in_progress");
    await agents.endTurn(main.sessionId);
    const second = await askCode(main.sessionId, {
      title: "Second change",
      description: "Change it too.",
    });
    expect((await unit.tasks.get(second.taskId)).status).toBe("in_progress");
    expect(runs.workStarts().filter((call) => call.taskId === second.taskId)).toHaveLength(1);
  });

  it("a restart while the card runs, and while who asked rests, gives one wake", async () => {
    await makeTeam();
    const main = await openMain(lead.id);
    const asked = await talk(main.sessionId, worker.id, "Restart question");
    const card = await askCode(asked.runId, {
      title: "Restart change",
      description: "Change it.",
    });
    const work = await workRunOf(card.taskId);
    await finishRun(asked.runId, "I asked for the card.");
    // A restart while the card runs.
    while (stops.length) stops.pop()!();
    flow = initializeFlow();
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
    await flow.recover();
    await drain();
    await finishRun(work, "Done.\nSTATUS: DONE");
    await approveByReviewer(card.taskId);
    // Another restart while who asked rests and the card waits for the person.
    while (stops.length) stops.pop()!();
    flow = initializeFlow();
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
    await flow.recover();
    await flow.approve(card.taskId, { by: "person" });
    await drain();
    await drain();
    expect((await unit.tasks.get(card.taskId)).status).toBe("done");
    const wakes = runs.continues().filter((call) => call.runId === asked.runId);
    expect(wakes).toHaveLength(1);
    expect(String(wakes[0].input?.prompt)).toContain(`- Restart change [${card.taskId}]: DONE`);
  });

  it("with no git it runs in the folder of the workspace, one at a time, and waits for the person", async () => {
    while (stops.length) stops.pop()!();
    flow = initializeFlow(false);
    hierarchies.useInUse((id, ...args) => flow.teamAtWork(id, ...args));
    await makeTeam();
    const main = await openMain(lead.id);
    const first = await askCode(main.sessionId, {
      title: "First change",
      description: "Do it.",
    });
    const firstWork = await workRunOf(first.taskId);
    expect(runs.workStarts(first.taskId)[0]!.request?.workspaceId).toBe(workspaceId);
    const second = await askCode(main.sessionId, {
      title: "Second change",
      description: "Do it.",
    });
    const waitingFolder = await unit.tasks.get(second.taskId);
    expect(runs.workStarts(second.taskId)).toHaveLength(0);
    expect(waitingFolder.status).toBe("todo");
    await flow.start(second.taskId, { by: "person" });
    await drain();
    const waited = await unit.tasks.get(second.taskId);
    expect(waited.waiting).toEqual({
      on: "folder",
      who: first.taskId,
      why: "First change is using the folder",
    });
    await finishRun(firstWork, "Done.\nSTATUS: DONE");
    await approveByReviewer(first.taskId);
    const inReview = await unit.tasks.get(first.taskId);
    expect(inReview.status).toBe("in_review");
    expect(inReview.waiting?.on).toBe("person");
    expect(delivery.merges).toHaveLength(0);
    await flow.approve(first.taskId, { by: "person" });
    await drain();
    expect((await unit.tasks.get(first.taskId)).status).toBe("done");
    await waitUntil(() => runs.workStarts(second.taskId).length > 0);
    expect(runs.workStarts(second.taskId)[0]!.request?.workspaceId).toBe(workspaceId);
  });
});
