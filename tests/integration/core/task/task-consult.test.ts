import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { PROVIDER_CALL_CHANNEL } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SESSION_LIVE_CHANNEL } from "../../../../src/backend/core/session/liveState";
import { SubagentError } from "../../../../src/backend/core/subagent/errors";
import type { SubagentService } from "../../../../src/backend/core/subagent/SubagentService";
import type {
  SubagentRunResult,
  SubagentStartRequest,
} from "../../../../src/backend/core/subagent/types";
import type { AgentCallService } from "../../../../src/backend/core/studio/AgentCallService";
import { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import {
  budgetReachedText,
  budgetText,
  type BudgetStop,
} from "../../../../src/backend/core/task/budget";
import type { TaskFlowDependencies } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import {
  TaskError,
  TaskTransitionError,
} from "../../../../src/backend/core/task/errors";
import {
  CONSULT_ANSWER_CUT,
  CONSULT_ANSWER_LIMIT,
} from "../../../../src/backend/core/task/wake";
import { SubagentSpawnTool } from "../../../../src/backend/core/tools/builtin/subagent.delegate.tool";
import { TaskReadTool } from "../../../../src/backend/core/tools/builtin/task.tools";
import { registerBudgetGate } from "../../../../src/backend/server/services/BudgetGate";
import { BudgetReachedError } from "../../../../src/shared/errors";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  let caught: unknown;
  let rejected = false;
  try {
    await promise;
  } catch (error: unknown) {
    caught = error;
    rejected = true;
  }
  expect(rejected, "the promise is rejected").toBe(true);
  return caught;
}

interface FakeConsultCall {
  request: Omit<SubagentStartRequest, "provider">;
  childSessionId: string;
  label: string;
  depth: number;
  started: boolean;
  active: boolean;
  settled: boolean;
  cancelReason?: string;
  resolve: (result: SubagentRunResult) => void;
  reject: (error: unknown) => void;
}

class FakeConsults {
  calls: FakeConsultCall[] = [];
  refuseWith: unknown;
  endBeforeStarted?: string;
  private counter = 0;

  private result(
    call: FakeConsultCall,
    patch: {
      content?: string;
      finishReason?: string;
      cancelled?: boolean;
    } = {}
  ): SubagentRunResult {
    return {
      childSessionId: call.childSessionId,
      parentSessionId: call.request.parentSessionId,
      provider: "spawn",
      depth: call.depth,
      label: call.label,
      finishReason: patch.finishReason ?? "stop",
      steps: 1,
      cancelled: patch.cancelled ?? false,
      content: patch.content ?? "",
    };
  }

  spawn(
    request: Omit<SubagentStartRequest, "provider">
  ): Promise<SubagentRunResult> {
    if (this.refuseWith !== undefined) {
      const error = this.refuseWith;
      this.refuseWith = undefined;
      return Promise.reject(error);
    }
    const childSessionId = `consult-child-${++this.counter}`;
    const label = String(request.label ?? "Agent");
    let resolve!: (result: SubagentRunResult) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<SubagentRunResult>((good, bad) => {
      resolve = good;
      reject = bad;
    });
    const call: FakeConsultCall = {
      request,
      childSessionId,
      label,
      depth: request.depth ?? 1,
      started: false,
      active: false,
      settled: false,
      resolve,
      reject,
    };
    this.calls.push(call);
    if (this.endBeforeStarted !== undefined) {
      const content = this.endBeforeStarted;
      this.endBeforeStarted = undefined;
      call.settled = true;
      resolve(this.result(call, { content }));
      queueMicrotask(() => {
        queueMicrotask(() => {
          call.started = true;
          request.onStarted?.({
            childSessionId,
            depth: call.depth,
            label: call.label,
          });
        });
      });
      return promise;
    }
    call.started = true;
    call.active = true;
    request.onStarted?.({
      childSessionId,
      depth: call.depth,
      label: call.label,
    });
    return promise;
  }

  async cancel(childSessionId: string, reason?: string): Promise<boolean> {
    const call = this.calls.find(
      (entry) => entry.childSessionId === childSessionId && entry.active
    );
    if (!call) return false;
    call.cancelReason = reason;
    call.active = false;
    call.settled = true;
    call.resolve(
      this.result(call, {
        content: "",
        finishReason: "cancelled",
        cancelled: true,
      })
    );
    return true;
  }

  isActive(childSessionId: string): boolean {
    return this.calls.some(
      (entry) => entry.childSessionId === childSessionId && entry.active
    );
  }

  answer(index: number, content: string): void {
    const call = this.calls[index];
    if (!call) throw new TaskError(`unknown consult call ${index}`);
    call.active = false;
    call.settled = true;
    call.resolve(this.result(call, { content }));
  }

  fail(index: number, error: unknown): void {
    const call = this.calls[index];
    if (!call) throw new TaskError(`unknown consult call ${index}`);
    call.active = false;
    call.settled = true;
    call.reject(error);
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
    input:
      | string
      | {
          content: string;
          id?: string;
          message?: Record<string, unknown>;
        },
    options: {
      onInputCommitted?: () => void;
      inputGuard?: (message: unknown) => boolean | Promise<boolean>;
    } = {}
  ) {
    const content = typeof input === "string" ? input.content : input.content;
    const id = typeof input === "string" ? undefined : input.id;
    const message =
      typeof input === "string"
        ? { id: id ?? `user-${this.calls.length}`, role: "user", content }
        : input.message ?? { id, role: "user", content };
    this.calls.push({
      sessionId,
      content,
      id,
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

  wakes(sessionId: string): AgentCall[] {
    return this.forSession(sessionId).filter(
      (call) => call.source?.kind === "consult"
    );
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
  throw new TaskError("the flow never settled");
}

function fakeRuns(): TaskFlowDependencies["runs"] {
  const unexpected = async (): Promise<never> => {
    throw new TaskError("No agentic run is expected in this test");
  };
  return {
    start: unexpected,
    continueRun: unexpected,
    cancel: unexpected,
    get: unexpected,
    onRunEnd: () => () => undefined,
  } as unknown as TaskFlowDependencies["runs"];
}

describe("TaskFlowService consult over RAM", () => {
  let unit: ScopingUnit;
  let sessions: SessionLogService;
  let bus: EventBus;
  let profiles: AgentProfileService;
  let agent: { id: string };
  let flow: TaskFlowService;
  let consults: FakeConsults;
  let agents: FakeAgents;
  let stops: Array<() => void>;
  let requesterId: string;

  function initializeFlow(withConsults: FakeConsults): TaskFlowService {
    const service = new TaskFlowService();
    stops.push(
      service.initialize({
        tasks: unit.tasks,
        runs: fakeRuns(),
        profiles,
        sessions,
        agents: agents as unknown as TaskFlowDependencies["agents"],
        bus,
        consults: withConsults,
      })
    );
    return service;
  }

  async function ask(
    options: {
      label?: string;
      prompt?: string;
      endBeforeStarted?: string;
      refuseWith?: unknown;
    } = {}
  ) {
    if (options.endBeforeStarted !== undefined) {
      consults.endBeforeStarted = options.endBeforeStarted;
    }
    if (options.refuseWith !== undefined) {
      consults.refuseWith = options.refuseWith;
    }
    const asked = await flow.consult({
      parentSessionId: requesterId,
      prompt: options.prompt ?? "Look at the diff",
      label: options.label ?? "Reviewer",
      agentProfileId: agent.id,
    });
    await drain(flow);
    return asked;
  }

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-consult");
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: unit.alias });
    bus = Service.get<EventBus>("harness-event-bus");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    agent = await profiles.create({
      name: "Reviewer",
      description: "Reviews the work",
      persona: "You review the work.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const session = await sessions.createSession({
      title: "Ordinary conversation",
      model: "mock-model",
      status: "active",
    });
    requesterId = session.sessionId;
    agents = new FakeAgents(sessions, bus);
    consults = new FakeConsults();
    stops = [];
    flow = initializeFlow(consults);
  });

  afterEach(async () => {
    while (stops.length) stops.pop()!();
    await unit.dispose();
  });

  it("is on no board", async () => {
    expect(flow.canConsult()).toBe(true);
    const asked = await ask();
    const task = await unit.tasks.get(asked.taskId);
    expect(task.kind).toBe("consult");
    expect(task.status).toBe("in_progress");
    expect(task.sessionId).toBe(asked.childSessionId);
    expect(task.requesterSessionId).toBe(requesterId);
    expect(await unit.tasks.list({})).toEqual([]);
    const columns = await unit.board.view({});
    expect(columns.columns.flatMap((column) => column.tasks)).toEqual([]);
    const graph = await unit.tasks.graph({});
    expect(graph.nodes.find((node) => node.id === asked.taskId)).toBeUndefined();
    expect(graph.edges).toEqual([]);
    expect(
      (await unit.tasks.list({ kinds: ["consult"] })).map((entry) => entry.id)
    ).toEqual([asked.taskId]);
  });

  it("two calls make one wake with both answers", async () => {
    const first = await ask({ label: "First agent" });
    const second = await ask({ label: "Second agent" });
    consults.answer(0, "First answer");
    await drain(flow);
    expect(agents.wakes(requesterId)).toHaveLength(0);
    consults.answer(1, "Second answer");
    await drain(flow);
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    const content = wakes[0].content;
    const firstLine = `- First agent [${first.taskId}]:\nFirst answer`;
    const secondLine = `- Second agent [${second.taskId}]:\nSecond answer`;
    expect(content).toContain(firstLine);
    expect(content).toContain(secondLine);
    expect(content.indexOf(firstLine)).toBeLessThan(
      content.indexOf(secondLine)
    );
    expect(wakes[0].source?.taskId).toBe(first.taskId);
    const storedFirst = await unit.tasks.get(first.taskId);
    const storedSecond = await unit.tasks.get(second.taskId);
    expect(storedFirst.status).toBe("done");
    expect(storedSecond.status).toBe("done");
    expect(storedFirst.notice).toBe("sent");
    expect(storedSecond.notice).toBe("sent");
  });

  it("a long answer is cut and can be read", async () => {
    const asked = await ask();
    const answer = `${"a".repeat(CONSULT_ANSWER_LIMIT)}${"b".repeat(500)}`;
    consults.answer(0, answer);
    await drain(flow);
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(answer.slice(0, CONSULT_ANSWER_LIMIT));
    expect(wakes[0].content).not.toContain(answer);
    expect(wakes[0].content.endsWith(`\n${CONSULT_ANSWER_CUT}`)).toBe(true);
    const thread = await unit.tasks.wholeThread(asked.taskId);
    const report = [...thread].reverse().find((row) => row.kind === "report");
    expect(report?.text).toBe(answer);
    const below = await flow.below(requesterId);
    expect(below.below.map((task) => task.id)).toEqual([asked.taskId]);
    const reader = new TaskReadTool({
      flow: () => flow,
      tasks: () => unit.tasks,
      sessions,
    });
    const output = await reader.execute(
      { taskId: asked.taskId },
      {
        sessionId: requesterId,
        workspaceRoot: process.cwd(),
        workingDirectory: process.cwd(),
      }
    );
    expect(output.isError).toBeUndefined();
    expect(JSON.parse(output.content)).toEqual({
      taskId: asked.taskId,
      report: answer,
    });
  });

  it("a refused call stores nothing and gives its reason", async () => {
    const refused = await rejection(
      ask({ refuseWith: new TaskError("No agent named \"ghost\"") })
    );
    expect(refused).toBeInstanceOf(TaskError);
    expect((refused as TaskError).message).toContain('No agent named "ghost"');
    expect(await unit.tasks.list({})).toEqual([]);
    expect(await unit.tasks.list({ kinds: ["consult"] })).toEqual([]);
    expect(consults.calls).toHaveLength(0);
    expect(agents.wakes(requesterId)).toEqual([]);
  });

  it("a failure arrives as the answer", async () => {
    const asked = await ask();
    consults.fail(0, new TaskError("the provider failed"));
    await drain(flow);
    const task = await unit.tasks.get(asked.taskId);
    expect(task.status).toBe("done");
    const thread = await unit.tasks.wholeThread(asked.taskId);
    const report = [...thread].reverse().find((row) => row.kind === "report");
    expect(report?.text).toContain("The agent failed:");
    expect(report?.text).toContain("the provider failed");
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(`- Reviewer [${asked.taskId}]:`);
    expect(wakes[0].content).toContain("The agent failed:");
    expect(wakes[0].content).toContain("the provider failed");
  });

  it("an agent that was stopped wakes nobody", async () => {
    const asked = await ask();
    await flow.cancel(asked.taskId, { by: "person", reason: "stop it" });
    await drain(flow);
    expect(consults.calls[0].cancelReason).toBe("stop it");
    const task = await unit.tasks.get(asked.taskId);
    expect(task.status).toBe("cancelled");
    const thread = await unit.tasks.wholeThread(asked.taskId);
    const report = [...thread].reverse().find((row) => row.kind === "report");
    expect(report?.text).toBe("The agent was stopped.");
    expect(agents.wakes(requesterId)).toEqual([]);
    const second = await ask();
    consults.answer(1, "Later answer");
    await drain(flow);
    const stored = await unit.tasks.get(asked.taskId);
    expect(stored.notice).toBe("sent");
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain("Later answer");
    expect((await unit.tasks.get(second.taskId)).notice).toBe("sent");
  });

  it("an agent that ends before its task is stored still wakes", async () => {
    const asked = await ask({ endBeforeStarted: "Answered early" });
    await drain(flow);
    const task = await unit.tasks.get(asked.taskId);
    expect(task.status).toBe("done");
    const thread = await unit.tasks.wholeThread(asked.taskId);
    const report = [...thread].reverse().find((row) => row.kind === "report");
    expect(report?.text).toBe("Answered early");
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(
      `- Reviewer [${asked.taskId}]:\nAnswered early`
    );
  });

  it("a consult is not started, approved nor told", async () => {
    const asked = await ask();
    const actions: Array<[string, () => Promise<unknown>]> = [
      ["start", () => flow.start(asked.taskId, { by: "person" })],
      ["retry", () => flow.retry(asked.taskId, { by: "person" })],
      ["approve", () => flow.approve(asked.taskId, { by: "person" })],
      [
        "requestChanges",
        () =>
          flow.requestChanges(asked.taskId, { by: "person", text: "fix it" }),
      ],
      [
        "message",
        () => flow.message(asked.taskId, { author: "person", text: "hello" }),
      ],
      ["move", () => flow.move(asked.taskId, "in_review", { by: "person" })],
      ["stop", () => flow.stop(asked.taskId, { by: "person" })],
      ["review", () => flow.review(asked.taskId, { by: "person" })],
      [
        "note",
        () => flow.note(asked.childSessionId, { did: "checked the diff" }),
      ],
    ];
    for (const [name, action] of actions) {
      const error = await rejection(action());
      expect(error, name).toBeInstanceOf(TaskTransitionError);
      expect((error as TaskTransitionError).code, name).toBe(409);
      expect((error as TaskTransitionError).message, name).toContain(
        "This is a question to an agent, not a card"
      );
    }
    await flow.recover();
    await drain(flow);
    const task = await unit.tasks.get(asked.taskId);
    expect(task.status).toBe("in_progress");
    expect(consults.calls).toHaveLength(1);
    expect(agents.wakes(requesterId)).toEqual([]);
  });

  it("after a restart the conversation is told once that the server stopped", async () => {
    const asked = await ask();
    while (stops.length) stops.pop()!();
    const restartedConsults = new FakeConsults();
    flow = initializeFlow(restartedConsults);
    await flow.recover();
    await drain(flow);
    const task = await unit.tasks.get(asked.taskId);
    expect(task.status).toBe("done");
    const thread = await unit.tasks.wholeThread(asked.taskId);
    const report = [...thread].reverse().find((row) => row.kind === "report");
    expect(report?.text).toBe(
      "The agent failed: The server stopped while the agent worked"
    );
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(
      "The agent failed: The server stopped while the agent worked"
    );
    expect(restartedConsults.calls).toHaveLength(0);
    await agents.endTurn(requesterId);
    await drain(flow);
    await flow.recover();
    await drain(flow);
    expect(agents.wakes(requesterId)).toHaveLength(1);
  });

  it("a consult stopped by a cap answers with the text of the cap and wakes who asked", async () => {
    const asked = await ask();
    await sessions.createSession({
      sessionId: asked.childSessionId,
      parentSessionId: requesterId,
      origin: "subagent",
      title: "Reviewer",
      model: "mock-model",
      status: "active",
    });
    const child = await sessions.getSession(asked.childSessionId);
    expect(child.taskId).toBeUndefined();
    const stop: BudgetStop = {
      cap: "task",
      name: "Look",
      spent: 1.2,
      limit: 1,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
      ask: false,
    };
    const disposeGate = registerBudgetGate(bus, {
      budget: Promise.resolve({
        check: async () => stop,
        near: async () => false,
      }),
      interactions: {
        requestApproval: async () => ({ approved: true }),
      },
      cost: { priceFor: () => undefined },
      sessions,
      tasks: unit.tasks,
      projects: unit.projects,
      flow,
    });
    let gateError: unknown;
    try {
      await bus.dispatch(PROVIDER_CALL_CHANNEL, {
        sessionId: asked.childSessionId,
        agentId: agent.id,
        turnId: "turn-1",
        runId: "turn-1",
        provider: "pbravo",
        model: "pbravo-model",
      });
    } catch (error: unknown) {
      gateError = error;
    } finally {
      disposeGate();
    }
    expect(gateError).toBeInstanceOf(BudgetReachedError);
    const whileUnwinding = await unit.tasks.get(asked.taskId);
    expect(whileUnwinding.status).toBe("done");
    consults.fail(
      0,
      new SubagentError(
        `Subagent child "${asked.childSessionId}" failed: ${budgetReachedText(stop)}`,
        "CHILD_FAILED"
      )
    );
    await drain(flow);
    const expected = `The agent stopped: ${budgetText(stop)}`;
    const settled = await unit.tasks.get(asked.taskId);
    expect(settled.status).toBe("done");
    const thread = await unit.tasks.wholeThread(asked.taskId);
    const report = [...thread].reverse().find((row) => row.kind === "report");
    expect(report?.text).toBe(expected);
    const wakes = agents.wakes(requesterId);
    expect(wakes).toHaveLength(1);
    expect(wakes[0].content).toContain(
      `- Reviewer [${asked.taskId}]:\n${expected}`
    );
  });

  it("the definition of a consulting spawn tool does not say the call always blocks", () => {
    const agentCalls = {
      list: () => [
        {
          callName: "reviewer",
          name: "Reviewer",
          description: "Reviews the work",
          agentProfileId: agent.id,
        },
      ],
      resolve: async () => undefined,
    };
    const consults = () =>
      ({ canConsult: () => true }) as unknown as Pick<
        TaskFlowService,
        "consult" | "canConsult"
      >;
    const tool = new SubagentSpawnTool(
      {} as unknown as SubagentService,
      agentCalls as unknown as AgentCallService,
      consults
    );
    const description = String(tool.definition().description ?? "");
    expect(description).toContain("Delegate one task");
    expect(description).toContain("- reviewer:");
    expect(description).toContain(
      "With agent the call answers at once, and the answer of the agent arrives by itself later: end your turn, or go on with other work."
    );
    expect(description).not.toContain("The call blocks until");
  });

  it("with nobody listening the tool waits, as before", async () => {
    const calls: Array<Omit<SubagentStartRequest, "provider">> = [];
    const blocking = {
      maxDepth: 2,
      spawn: async (request: Omit<SubagentStartRequest, "provider">) => {
        calls.push(request);
        return {
          childSessionId: "blocking-child-1",
          parentSessionId: request.parentSessionId,
          provider: "spawn",
          depth: 1,
          label: String(request.label ?? "Reviewer"),
          finishReason: "stop",
          steps: 1,
          cancelled: false,
          content: "child answer",
        } satisfies SubagentRunResult;
      },
    };
    const agentCalls = {
      resolve: async (callName: string) =>
        callName === "reviewer"
          ? {
              callName: "reviewer",
              name: "Reviewer",
              description: "Reviews the work",
              agentProfileId: agent.id,
            }
          : undefined,
      list: () => [],
    };
    const tool = new SubagentSpawnTool(
      blocking as unknown as SubagentService,
      agentCalls as unknown as AgentCallService
    );
    expect(tool.definition().description).not.toContain(
      "the call answers at once"
    );
    const output = await tool.execute(
      { agent: "reviewer", prompt: "Review the diff" },
      {
        sessionId: requesterId,
        workspaceRoot: process.cwd(),
        workingDirectory: process.cwd(),
      }
    );
    expect(output.isError).toBeUndefined();
    expect(output.content).toContain("child session: blocking-child-1");
    expect(output.content).toContain("child answer");
    expect(output.meta?.childSessionId).toBe("blocking-child-1");
    expect(calls).toHaveLength(1);
    expect(calls[0].agentProfileId).toBe(agent.id);
    expect(calls[0].parentSessionId).toBe(requesterId);
  });
});
