import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService, Repository } from "@decaf-ts/core";
import { TeamTask } from "../../../../src/backend/core/team/models";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  TEAM_TASK_CHANGE_CHANNEL,
  TeamTaskService,
} from "../../../../src/backend/core/team/TeamTaskService";
import { TeamError, TeamRunError } from "../../../../src/backend/core/team/errors";
import {
  assertTaskGraphCandidate,
  assertTeamNodeGraph,
  TeamTaskGraphError,
} from "../../../../src/backend/core/team/task-graph";
import { TeamRunner } from "../../../../src/backend/core/team/TeamRunner";
import type {
  TeamNode,
  TeamNodeExecutionContext,
  TeamNodeExecutor,
  TeamNodeResult,
  TeamTaskChange,
} from "../../../../src/backend/core/team/types";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function node(id: string, blockedBy: string[] = []): TeamNode {
  return {
    id,
    subject: `Subject ${id}`,
    description: `Description for ${id}`,
    blockedBy,
  };
}

function tick(ms = 0): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface RecordingExecutorOptions {
  failOn?: string;
  onExecute?: (context: TeamNodeExecutionContext) => Promise<void> | void;
}

class RecordingExecutor implements TeamNodeExecutor {
  readonly order: string[] = [];
  readonly executions: TeamNodeExecutionContext[] = [];

  constructor(private readonly options: RecordingExecutorOptions = {}) {}

  async execute(context: TeamNodeExecutionContext): Promise<TeamNodeResult> {
    this.order.push(context.node.id);
    this.executions.push(context);
    if (this.options.onExecute) await this.options.onExecute(context);
    if (this.options.failOn === context.node.id) {
      throw new Error(`executor exploded on ${context.node.id}`);
    }
    return { content: `result:${context.node.id}` };
  }
}

async function capture(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("agent team task DAG (unit)", () => {
  let bus: EventBus;
  let teams: TeamTaskService;
  let alias: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    teams = new TeamTaskService();
    alias = `harness-team-unit-${randomUUID()}`;
    await teams.initialize({ adapter: "ram", alias, waitTimeoutMs: 2000 });
  });

  afterEach(() => {
    teams.dispose();
    Adapter.unregister(alias);
    bus.clear();
  });

  it("keeps a dependent task not-ready until its blocker completes", async () => {
    const teamId = "team-ready";
    const a = await teams.createTask({
      teamId,
      id: "A",
      subject: "First node",
      description: "first node",
    });
    const b = await teams.createTask({
      teamId,
      id: "B",
      subject: "Second node",
      description: "second node",
      blockedBy: ["A"],
    });

    expect(a.ready).toBe(true);
    expect(b.ready).toBe(false);

    await teams.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 1,
      action: "claim",
      actorId: "tester",
    });
    await teams.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 2,
      action: "complete",
      actorId: "tester",
    });

    expect((await teams.getTask(teamId, "A")).status).toBe("completed");
    expect((await teams.getTask(teamId, "B")).ready).toBe(true);
  });

  it("runs a two-node DAG in dependency order and completes both tasks", async () => {
    const teamId = "team-run";
    const executor = new RecordingExecutor();
    const runner = new TeamRunner(teams, { waitTimeoutMs: 5000 });

    const result = await runner.run({
      teamId,
      nodes: [node("A"), node("B", ["A"])],
      actorId: "tester",
      isLead: true,
      executor,
    });

    expect(executor.order).toEqual(["A", "B"]);
    expect(Object.keys(result.results).sort()).toEqual(["A", "B"]);
    expect(result.results.A.content).toBe("result:A");
    expect(result.results.B.content).toBe("result:B");

    const tasks = await teams.listTasks(teamId);
    expect(tasks.map((task) => [task.id, task.status])).toEqual([
      ["A", "completed"],
      ["B", "completed"],
    ]);
  });

  it("resolves waitForChange when a task revision advances and emits the change", async () => {
    const teamId = "team-change";
    const created = await teams.createTask({
      teamId,
      id: "A",
      subject: "Watched node",
      description: "watched node",
    });

    const observed: TeamTaskChange[] = [];
    const dispose = bus.register<TeamTaskChange>(
      TEAM_TASK_CHANGE_CHANNEL,
      "emit",
      (change) => {
        observed.push(change);
      }
    );

    try {
      const wait = teams.waitForChange("A", {
        afterRevision: created.revision,
        timeoutMs: 2000,
      });
      await tick(10);
      const claimed = await teams.updateTask({
        teamId,
        taskId: "A",
        expectedRevision: 1,
        action: "claim",
        actorId: "tester",
      });
      const changed = await wait;

      expect(changed.id).toBe("A");
      expect(changed.revision).toBe(2);
      expect(changed.status).toBe("in_progress");
      expect(claimed.revision).toBe(2);
      expect(
        observed.some(
          (change) => change.task.id === "A" && change.task.revision === 2
        )
      ).toBe(true);
    } finally {
      dispose();
    }
  });

  it("rejects a cyclic node graph before creating any task", async () => {
    const teamId = "team-cycle";
    const executor = new RecordingExecutor();
    const runner = new TeamRunner(teams, { waitTimeoutMs: 5000 });

    const error = await capture(
      runner.run({
        teamId,
        nodes: [node("c1", ["c2"]), node("c2", ["c1"])],
        actorId: "tester",
        isLead: true,
        executor,
      })
    );

    expect(error).toBeInstanceOf(TeamError);
    expect((error as TeamError).teamCode).toBe(
      "TEAM_TASK_DEPENDENCY_CYCLE"
    );
    expect(executor.order).toEqual([]);
    expect(await teams.listTasks(teamId)).toEqual([]);
  });

  it("flags cycles through the graph utilities with violation=cycle", async () => {
    let nodeError: unknown;
    try {
      assertTeamNodeGraph([node("x", ["y"]), node("y", ["x"])]);
    } catch (error: unknown) {
      nodeError = error;
    }
    expect(nodeError).toBeInstanceOf(TeamTaskGraphError);
    expect((nodeError as TeamTaskGraphError).violation).toBe("cycle");

    let candidateError: unknown;
    try {
      assertTaskGraphCandidate(
        [{ id: "a", status: "pending", blockedBy: ["b"] }],
        { id: "b", status: "pending", blockedBy: ["a"] }
      );
    } catch (error: unknown) {
      candidateError = error;
    }
    expect(candidateError).toBeInstanceOf(TeamTaskGraphError);
    expect((candidateError as TeamTaskGraphError).violation).toBe("cycle");
  });

  it("surfaces a structured TeamRunError when a node executor fails", async () => {
    const teamId = "team-fail";
    const executor = new RecordingExecutor({ failOn: "f1" });
    const runner = new TeamRunner(teams, { waitTimeoutMs: 5000 });

    const error = await capture(
      runner.run({
        teamId,
        nodes: [node("f1"), node("f2", ["f1"])],
        actorId: "tester",
        isLead: true,
        executor,
      })
    );

    expect(error).toBeInstanceOf(TeamRunError);
    const failure = error as TeamRunError;
    expect(failure.teamCode).toBe("TEAM_NODE_FAILED");
    expect(failure.nodeId).toBe("f1");
    expect(failure.taskId).toBe("f1");
    expect(failure.completed).not.toContain("f1");
    expect(failure.completed).not.toContain("f2");
    expect(Object.keys(failure.results)).toEqual([]);
    expect(failure.cause).toBeInstanceOf(Error);

    expect(executor.order).toEqual(["f1"]);

    const tasks = await teams.listTasks(teamId);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    expect(byId.get("f1")?.status).toBe("pending");
    expect(byId.get("f2")?.status).toBe("pending");

    await tick(100);
  });

  it("keeps task ids team-local so two teams can reuse the same id", async () => {
    const a = await teams.createTask({
      teamId: "team-a",
      id: "A",
      subject: "Team A node",
      description: "first team",
    });
    const b = await teams.createTask({
      teamId: "team-b",
      id: "A",
      subject: "Team B node",
      description: "second team",
    });

    expect(a.teamId).toBe("team-a");
    expect(b.teamId).toBe("team-b");
    expect((await teams.getTask("team-a", "A")).subject).toBe("Team A node");
    expect((await teams.getTask("team-b", "A")).subject).toBe("Team B node");
    expect((await teams.listTasks("team-a")).map((task) => task.id)).toEqual([
      "A",
    ]);
    expect((await teams.listTasks("team-b")).map((task) => task.id)).toEqual([
      "A",
    ]);

    const wait = teams.waitForChange("A", {
      teamId: "team-b",
      afterRevision: b.revision,
      timeoutMs: 2000,
    });
    await tick(10);
    await teams.updateTask({
      teamId: "team-b",
      taskId: "A",
      expectedRevision: b.revision,
      action: "claim",
      actorId: "tester",
    });
    expect((await wait).teamId).toBe("team-b");
  });

  it("claims and updates a task saved under the old raw-id key", async () => {
    Repository.forModel(TeamTask, alias);
    Adapter.setCurrent(alias);
    const raw = new TeamTask({
      id: "old-1",
      teamId: "team-old",
      revision: 1,
      subject: "Old task",
      description: "saved before team-scoped keys",
      status: "pending",
      blockedBy: [],
      writeScopes: [],
      createdAt: 1,
      updatedAt: 1,
    });
    await ModelService.forModel<TeamTask, ModelService<TeamTask>>(
      TeamTask
    ).create(raw);

    expect((await teams.listTasks("team-old")).map((task) => task.id)).toEqual(
      ["old-1"]
    );
    expect((await teams.getTask("team-old", "old-1")).subject).toBe("Old task");
    const claimed = await teams.updateTask({
      teamId: "team-old",
      taskId: "old-1",
      expectedRevision: 1,
      action: "claim",
      actorId: "tester",
    });
    expect(claimed.id).toBe("old-1");
    expect(claimed.status).toBe("in_progress");
    const edited = await teams.updateTask({
      teamId: "team-old",
      taskId: "old-1",
      expectedRevision: 2,
      action: "edit",
      actorId: "tester",
      subject: "Renamed task",
    });
    expect(edited.subject).toBe("Renamed task");
    expect(
      (
        await teams.waitForChange("old-1", {
          teamId: "team-old",
          afterRevision: 2,
        })
      ).id
    ).toBe("old-1");
  });

  it("adopts the flavour of an existing adapter alias when no adapter kind is named", async () => {
    const adopted = new TeamTaskService();
    try {
      await adopted.initialize({ alias, waitTimeoutMs: 500 });
      const created = await adopted.createTask({
        teamId: "team-adopt",
        id: "A",
        subject: "Adopted alias task",
        description: "stored in the session adapter",
      });
      expect(created.id).toBe("A");
      expect(adopted.adapterAlias).toBe(alias);
    } finally {
      adopted.dispose();
    }
  });
});
