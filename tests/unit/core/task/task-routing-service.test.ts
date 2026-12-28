import "reflect-metadata";
import { HarnessError } from "../../../../src/shared/errors";
import {
  TaskNotFoundError,
  TaskRouteReferenceError,
  TaskRoutingError,
} from "../../../../src/backend/core/task/errors";
import {
  TaskRoutingService,
  type TaskRoutingAgentProfiles,
  type TaskRoutingAgenticRuns,
  type TaskRoutingDependencies,
  type TaskRoutingSessionLog,
  type TaskRoutingSessions,
  type TaskRoutingTaskStore,
  type TaskRoutingWorkflows,
} from "../../../../src/backend/core/task/TaskRoutingService";
import type {
  SetTaskRouteRequest,
  TaskRouteTarget,
  TaskView,
} from "../../../../src/backend/core/task/types";
import { describe, it, expect, vi, type Mock } from "vitest";

function taskView(overrides: Partial<TaskView> = {}): TaskView {
  return {
    id: "task-1",
    title: "Wire the routing layer",
    description: "Give a task one run target",
    status: "todo",
    priority: "high",
    projectId: "project-1",
    source: "local",
    order: 0,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

class FakeTaskStore implements TaskRoutingTaskStore {
  readonly writes: SetTaskRouteRequest[] = [];

  constructor(private task: TaskView) {}

  async get(id: string): Promise<TaskView> {
    if (id !== this.task.id) {
      throw new TaskNotFoundError(`Task "${id}" was not found`);
    }
    return { ...this.task };
  }

  async setRoute(id: string, patch: SetTaskRouteRequest): Promise<TaskView> {
    if (id !== this.task.id) {
      throw new TaskNotFoundError(`Task "${id}" was not found`);
    }
    this.writes.push({ ...patch });
    const next = { ...this.task } as TaskView & Record<string, unknown>;
    for (const key of [
      "agentProfileId",
      "workflowId",
      "sessionId",
      "runId",
    ] as const) {
      const value = patch[key];
      if (value === undefined) continue;
      if (value === null) delete next[key];
      else next[key] = value;
    }
    this.task = next as TaskView;
    return { ...this.task };
  }

  snapshot(): TaskView {
    return { ...this.task };
  }
}

interface Harness {
  routing: TaskRoutingService;
  store: FakeTaskStore;
  profiles: { runtimeOf: Mock };
  agentic: { start: Mock; get: Mock };
  workflows: { get: Mock; run: Mock; getRun: Mock };
  sessions: { create: Mock; get: Mock };
  sessionLog: { append: Mock };
  setTask(task: TaskView): void;
}

function harness(
  initial: TaskView = taskView(),
  overrides: Partial<TaskRoutingDependencies> = {}
): Harness {
  let store = new FakeTaskStore(initial);
  const profiles: TaskRoutingAgentProfiles = {
    runtimeOf: vi.fn(async (id: string) => {
      if (id !== "profile-known") {
        throw new HarnessError(
          `Agent profile "${id}" was not found`,
          "AgentProfileNotFoundError",
          404
        );
      }
      return { agentId: id, name: "Reviewer" };
    }),
  };
  let runCounter = 0;
  const agentic: TaskRoutingAgenticRuns = {
    start: vi.fn(async () => {
      runCounter += 1;
      return {
        runId: `run-${runCounter}`,
        status: "running",
        rootSessionId: `run-session-${runCounter}`,
      };
    }),
    get: vi.fn(async (runId: string) => ({ runId, status: "done" })),
  };
  let workflowCounter = 0;
  const workflows: TaskRoutingWorkflows = {
    get: vi.fn(async (id: string) => {
      if (id !== "workflow-known") {
        throw new HarnessError(
          `Workflow "${id}" was not found`,
          "WorkflowNotFoundError",
          404
        );
      }
      return { id, name: "Review flow" };
    }),
    run: vi.fn(async (id: string) => {
      workflowCounter += 1;
      return { id: `wrun-${workflowCounter}`, status: "done", workflowId: id };
    }),
    getRun: vi.fn(async (runId: string) => ({
      id: runId,
      status: "done",
    })),
  };
  let sessionCounter = 0;
  const sessions: TaskRoutingSessions = {
    create: vi.fn(async (input: { title?: string }) => {
      sessionCounter += 1;
      return {
        sessionId: `chat-${sessionCounter}`,
        ...(input.title ? { title: input.title } : {}),
      };
    }),
    get: vi.fn(async (sessionId: string) => {
      if (!sessionId.startsWith("chat-")) throw new Error("session missing");
      return { sessionId };
    }),
  };
  const sessionLog: TaskRoutingSessionLog = {
    append: vi.fn(async () => undefined),
  };

  const deps: TaskRoutingDependencies = {
    tasks: {
      get: (id: string) => store.get(id),
      setRoute: (id: string, patch: SetTaskRouteRequest) =>
        store.setRoute(id, patch),
    },
    profiles,
    agentic,
    workflows,
    sessions,
    sessionLog,
    ...overrides,
  };

  return {
    routing: new TaskRoutingService(deps),
    get store() {
      return store;
    },
    profiles: profiles as unknown as { runtimeOf: Mock },
    agentic: agentic as unknown as { start: Mock; get: Mock },
    workflows: workflows as unknown as {
      get: Mock;
      run: Mock;
      getRun: Mock;
    },
    sessions: sessions as unknown as { create: Mock; get: Mock },
    sessionLog: sessionLog as unknown as { append: Mock },
    setTask(task: TaskView) {
      store = new FakeTaskStore(task);
      (deps.tasks as any).get = (id: string) => store.get(id);
      (deps.tasks as any).setRoute = (id: string, patch: SetTaskRouteRequest) =>
        store.setRoute(id, patch);
    },
  };
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("TaskRoutingService (unit, injected doubles)", () => {
  it("starts an agent run and persists the profile, run, and session refs", async () => {
    const unit = harness();

    const result = await unit.routing.route("task-1", {
      target: "agent",
      agentProfileId: "profile-known",
    });

    expect(result.status).toBe("routed");
    expect(result.target).toBe("agent");
    expect(result.agentProfileId).toBe("profile-known");
    expect(result.runId).toBe("run-1");
    expect(result.sessionId).toBe("run-session-1");
    expect(unit.agentic.start).toHaveBeenCalledTimes(1);
    expect(unit.agentic.start.mock.calls[0][0]).toMatchObject({
      rootAgentId: "profile-known",
      label: "Wire the routing layer",
    });
    expect(unit.store.snapshot()).toMatchObject({
      agentProfileId: "profile-known",
      runId: "run-1",
      sessionId: "run-session-1",
    });
  });

  it("forwards the task project into the agentic run credential scope", async () => {
    const unit = harness(taskView({ projectId: "project-scoped" }));

    await unit.routing.route("task-1", {
      target: "agent",
      agentProfileId: "profile-known",
    });

    expect(unit.agentic.start.mock.calls[0][0]).toMatchObject({
      rootAgentId: "profile-known",
      projectId: "project-scoped",
    });
  });

  it("omits the project scope when the task has no project", async () => {
    const unit = harness(taskView({ projectId: undefined }));

    await unit.routing.route("task-1", {
      target: "agent",
      agentProfileId: "profile-known",
    });

    expect(unit.agentic.start.mock.calls[0][0]).not.toHaveProperty(
      "projectId"
    );
  });

  it("returns linked for a repeated agent route without starting a second run", async () => {
    const unit = harness();
    const request = {
      target: "agent" as TaskRouteTarget,
      agentProfileId: "profile-known",
    };

    const first = await unit.routing.route("task-1", request);
    const second = await unit.routing.route("task-1", request);

    expect(first.status).toBe("routed");
    expect(second.status).toBe("linked");
    expect(second.runId).toBe(first.runId);
    expect(unit.agentic.start).toHaveBeenCalledTimes(1);
  });

  it("force starts a fresh agent run", async () => {
    const unit = harness();
    const request = {
      target: "agent" as TaskRouteTarget,
      agentProfileId: "profile-known",
    };

    const first = await unit.routing.route("task-1", request);
    const forced = await unit.routing.route("task-1", {
      ...request,
      force: true,
    });

    expect(forced.status).toBe("routed");
    expect(forced.runId).toBe("run-2");
    expect(forced.runId).not.toBe(first.runId);
    expect(unit.agentic.start).toHaveBeenCalledTimes(2);
    expect(unit.store.snapshot().runId).toBe("run-2");
  });

  it("two routes at once start one run and the second is linked", async () => {
    const unit = harness();
    unit.agentic.start.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return {
        runId: "run-slow",
        status: "running",
        rootSessionId: "run-session-slow",
      };
    });
    const request = {
      target: "agent" as TaskRouteTarget,
      agentProfileId: "profile-known",
    };

    const results = await Promise.all([
      unit.routing.route("task-1", request),
      unit.routing.route("task-1", request),
    ]);

    expect(unit.agentic.start).toHaveBeenCalledTimes(1);
    expect(results.map((result) => result.status).sort()).toEqual([
      "linked",
      "routed",
    ]);
    expect(results.every((result) => result.runId === "run-slow")).toBe(true);
  });

  it("rejects an unknown agent profile (422) before writing route fields", async () => {
    const unit = harness();

    const error = await rejection(
      unit.routing.route("task-1", {
        target: "agent",
        agentProfileId: "profile-missing",
      })
    );

    expect(error).toBeInstanceOf(TaskRouteReferenceError);
    expect(error.code).toBe(422);
    expect(unit.agentic.start).not.toHaveBeenCalled();
    expect(unit.store.writes).toHaveLength(0);
    expect(unit.store.snapshot().agentProfileId).toBeUndefined();
  });

  it("rejects a missing agentProfileId (400)", async () => {
    const unit = harness();

    const error = await rejection(
      unit.routing.route("task-1", { target: "agent" })
    );

    expect(error).toBeInstanceOf(TaskRoutingError);
    expect(error.code).toBe(400);
    expect(unit.store.writes).toHaveLength(0);
  });

  it("starts a workflow run and persists the workflow and run refs", async () => {
    const unit = harness();

    const result = await unit.routing.route("task-1", {
      target: "workflow",
      workflowId: "workflow-known",
      input: "summarise this task",
      variables: { branch: "main" },
    });

    expect(result.status).toBe("routed");
    expect(result.target).toBe("workflow");
    expect(result.workflowId).toBe("workflow-known");
    expect(result.runId).toBe("wrun-1");
    expect(unit.workflows.run).toHaveBeenCalledTimes(1);
    expect(unit.workflows.run.mock.calls[0][0]).toBe("workflow-known");
    expect(unit.workflows.run.mock.calls[0][1]).toMatchObject({
      input: "summarise this task",
      variables: { taskId: "task-1", branch: "main" },
    });
    expect(unit.store.snapshot()).toMatchObject({
      workflowId: "workflow-known",
      runId: "wrun-1",
    });
    expect(unit.store.snapshot().agentProfileId).toBeUndefined();
  });

  it("returns linked for a repeated workflow route", async () => {
    const unit = harness();
    const request = {
      target: "workflow" as TaskRouteTarget,
      workflowId: "workflow-known",
    };

    const first = await unit.routing.route("task-1", request);
    const second = await unit.routing.route("task-1", request);

    expect(second.status).toBe("linked");
    expect(second.runId).toBe(first.runId);
    expect(unit.workflows.run).toHaveBeenCalledTimes(1);
  });

  it("rejects an unknown workflow id (422) before writing route fields", async () => {
    const unit = harness();

    const error = await rejection(
      unit.routing.route("task-1", {
        target: "workflow",
        workflowId: "workflow-missing",
      })
    );

    expect(error).toBeInstanceOf(TaskRouteReferenceError);
    expect(error.code).toBe(422);
    expect(unit.workflows.run).not.toHaveBeenCalled();
    expect(unit.store.writes).toHaveLength(0);
  });

  it("rejects an unknown agentProfileId on a workflow route (422) before writing route fields", async () => {
    const unit = harness();

    const error = await rejection(
      unit.routing.route("task-1", {
        target: "workflow",
        workflowId: "workflow-known",
        agentProfileId: "profile-missing",
      })
    );

    expect(error).toBeInstanceOf(TaskRouteReferenceError);
    expect(error.code).toBe(422);
    expect(unit.workflows.run).not.toHaveBeenCalled();
    expect(unit.store.writes).toHaveLength(0);
    expect(unit.store.snapshot().workflowId).toBeUndefined();
    expect(unit.store.snapshot().agentProfileId).toBeUndefined();
  });

  it("forwards a known agentProfileId on a workflow route", async () => {
    const unit = harness();

    await unit.routing.route("task-1", {
      target: "workflow",
      workflowId: "workflow-known",
      agentProfileId: "profile-known",
    });

    expect(unit.workflows.run.mock.calls[0][1]).toMatchObject({
      agentProfileId: "profile-known",
    });
  });

  it("rejects non-object workflow variables (400) before starting a run", async () => {
    const unit = harness();

    for (const variables of ["not-an-object", 42, ["array"]]) {
      const error = await rejection(
        unit.routing.route("task-1", {
          target: "workflow",
          workflowId: "workflow-known",
          variables: variables as any,
        })
      );
      expect(error).toBeInstanceOf(TaskRoutingError);
      expect(error.code).toBe(400);
    }

    expect(unit.workflows.run).not.toHaveBeenCalled();
    expect(unit.store.writes).toHaveLength(0);
  });

  it("rejects workflow variables that serialize over 8000 characters (400)", async () => {
    const unit = harness();

    const error = await rejection(
      unit.routing.route("task-1", {
        target: "workflow",
        workflowId: "workflow-known",
        variables: { blob: "x".repeat(8_001) },
      })
    );

    expect(error).toBeInstanceOf(TaskRoutingError);
    expect(error.code).toBe(400);
    expect(error.message).toContain("8000");
    expect(unit.workflows.run).not.toHaveBeenCalled();
    expect(unit.store.writes).toHaveLength(0);
  });

  it("rejects Date, Map, and class-instance workflow variables as non-plain objects (400) and persists nothing", async () => {
    class RouteVariables {
      branch = "main";
    }
    const cases: Array<[string, unknown]> = [
      ["Date", new Date("2026-01-01T00:00:00.000Z")],
      ["Map", new Map<string, unknown>([["branch", "main"]])],
      ["class instance", new RouteVariables()],
    ];

    for (const [, variables] of cases) {
      const unit = harness();
      const error = await rejection(
        unit.routing.route("task-1", {
          target: "workflow",
          workflowId: "workflow-known",
          variables: variables as any,
        })
      );

      expect(error).toBeInstanceOf(TaskRoutingError);
      expect(error.code).toBe(400);
      expect(error.message).toContain("plain object");
      expect(unit.workflows.run).not.toHaveBeenCalled();
      expect(unit.store.writes).toHaveLength(0);
      expect(unit.store.snapshot().workflowId).toBeUndefined();
      expect(unit.store.snapshot().runId).toBeUndefined();
    }
  });

  it("accepts a plain object and a null-prototype object as workflow variables", async () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ["plain object", { branch: "main" }],
      [
        "null-prototype object",
        Object.assign(Object.create(null), { branch: "dev" }),
      ],
    ];

    for (const [, variables] of cases) {
      const unit = harness();
      const result = await unit.routing.route("task-1", {
        target: "workflow",
        workflowId: "workflow-known",
        variables,
      });

      expect(result.status).toBe("routed");
      expect(unit.workflows.run).toHaveBeenCalledTimes(1);
      expect(unit.workflows.run.mock.calls[0][1]).toMatchObject({
        variables: { taskId: "task-1", branch: variables.branch },
      });
      expect(unit.store.snapshot()).toMatchObject({
        workflowId: "workflow-known",
        runId: "wrun-1",
      });
    }
  });

  it("creates a chat session, seeds task context, and links the session", async () => {
    const unit = harness();

    const result = await unit.routing.route("task-1", { target: "chat" });

    expect(result.status).toBe("routed");
    expect(result.target).toBe("chat");
    expect(result.sessionId).toBe("chat-1");
    expect(unit.sessions.create).toHaveBeenCalledTimes(1);
    expect(unit.sessionLog.append).toHaveBeenCalledTimes(1);
    const [sessionId, type, payload] = unit.sessionLog.append.mock.calls[0];
    expect(sessionId).toBe("chat-1");
    expect(type).toBe("task/context");
    expect(payload).toMatchObject({
      taskId: "task-1",
      title: "Wire the routing layer",
      status: "todo",
      priority: "high",
      projectId: "project-1",
    });
    expect(unit.store.snapshot().sessionId).toBe("chat-1");
    expect(unit.store.snapshot().agentProfileId).toBeUndefined();
    expect(unit.store.snapshot().workflowId).toBeUndefined();
  });

  it("returns the same linked chat session on a repeat and seeds it only once", async () => {
    const unit = harness();
    const request = { target: "chat" as TaskRouteTarget };

    const first = await unit.routing.route("task-1", request);
    const second = await unit.routing.route("task-1", request);

    expect(second.status).toBe("linked");
    expect(second.sessionId).toBe(first.sessionId);
    expect(unit.sessions.create).toHaveBeenCalledTimes(1);
    expect(unit.sessionLog.append).toHaveBeenCalledTimes(1);
  });

  it("force creates a new chat session and seeds it", async () => {
    const unit = harness();
    const request = { target: "chat" as TaskRouteTarget };

    const first = await unit.routing.route("task-1", request);
    const forced = await unit.routing.route("task-1", {
      ...request,
      force: true,
    });

    expect(forced.status).toBe("routed");
    expect(forced.sessionId).toBe("chat-2");
    expect(forced.sessionId).not.toBe(first.sessionId);
    expect(unit.sessions.create).toHaveBeenCalledTimes(2);
    expect(unit.sessionLog.append).toHaveBeenCalledTimes(2);
  });

  it("rejects a missing or unknown target (400)", async () => {
    const unit = harness();

    const missing = await rejection(
      unit.routing.route("task-1", {} as any)
    );
    const unknown = await rejection(
      unit.routing.route("task-1", { target: "bogus" } as any)
    );

    expect(missing).toBeInstanceOf(TaskRoutingError);
    expect(missing.code).toBe(400);
    expect(unknown).toBeInstanceOf(TaskRoutingError);
    expect(unknown.code).toBe(400);
  });

  it("reports a clear 503 when a route dependency is not wired", async () => {
    const unit = harness(taskView(), { agentic: undefined });

    const error = await rejection(
      unit.routing.route("task-1", {
        target: "agent",
        agentProfileId: "profile-known",
      })
    );

    expect(error).toBeInstanceOf(HarnessError);
    expect(error.code).toBe(503);
    expect(error.message).toContain("TaskRoutingUnavailableError");
    expect(error.message).toContain("agentic run");
  });

  it("clears every routing ref on unroute without cancelling the run", async () => {
    const unit = harness(
      taskView({
        agentProfileId: "profile-known",
        runId: "run-9",
        sessionId: "run-session-9",
      })
    );

    const cleared = await unit.routing.unroute("task-1");

    expect(cleared.agentProfileId).toBeUndefined();
    expect(cleared.workflowId).toBeUndefined();
    expect(cleared.sessionId).toBeUndefined();
    expect(cleared.runId).toBeUndefined();
    expect(unit.store.writes).toEqual([
      {
        agentProfileId: null,
        workflowId: null,
        sessionId: null,
        runId: null,
      },
    ]);
  });

  it("current() reports the active route target and live run status", async () => {
    const unit = harness(
      taskView({ agentProfileId: "profile-known", runId: "run-1" })
    );

    const current = await unit.routing.current("task-1");

    expect(current.target).toBe("agent");
    expect(current.runStatus).toBe("done");
    expect(unit.agentic.get).toHaveBeenCalledWith("run-1");
  });

  it("defaults the agent prompt to the task context and bounds a custom prompt", async () => {
    const unit = harness();

    await unit.routing.route("task-1", {
      target: "agent",
      agentProfileId: "profile-known",
    });
    const defaultPrompt = unit.agentic.start.mock.calls[0][0].prompt as string;
    expect(defaultPrompt).toContain("Task: Wire the routing layer");
    expect(defaultPrompt).toContain("Task id: task-1");
    expect(defaultPrompt).toContain("Status: todo");
    expect(defaultPrompt).toContain("Priority: high");

    await unit.routing.route("task-1", {
      target: "agent",
      agentProfileId: "profile-known",
      prompt: "  custom prompt  ",
      force: true,
    });
    expect(unit.agentic.start.mock.calls[1][0].prompt).toBe("custom prompt");
  });

  it("unknown task ids surface as TaskNotFoundError", async () => {
    const unit = harness();

    const error = await rejection(
      unit.routing.route("task-missing", { target: "chat" })
    );

    expect(error).toBeInstanceOf(TaskNotFoundError);
    expect(error.code).toBe(404);
  });
});
