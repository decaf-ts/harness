import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  TEAM_TASK_CHANGE_CHANNEL,
  TeamTaskService,
} from "../../../../src/backend/core/team/TeamTaskService";
import { TeamRunError } from "../../../../src/backend/core/team/errors";
import { TeamRunner } from "../../../../src/backend/core/team/TeamRunner";
import type {
  TeamNode,
  TeamNodeExecutionContext,
  TeamNodeExecutor,
  TeamNodeResult,
  TeamTaskChange,
} from "../../../../src/backend/core/team/types";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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

interface DependencyCheck {
  nodeId: string;
  blockerId: string;
  completedStatus: string;
  advancedRevision: number;
}

class DagExecutor implements TeamNodeExecutor {
  readonly order: string[] = [];
  readonly dependencyChecks: DependencyCheck[] = [];

  constructor(
    private readonly teams: TeamTaskService,
    private readonly failOn?: string
  ) {}

  async execute(context: TeamNodeExecutionContext): Promise<TeamNodeResult> {
    this.order.push(context.node.id);
    for (const blockerId of context.node.blockedBy ?? []) {
      const completed = await this.teams.waitForTaskCompleted(blockerId, {
        timeoutMs: 2000,
      });
      const advanced = await this.teams.waitForChange(blockerId, {
        afterRevision: 1,
        timeoutMs: 2000,
      });
      this.dependencyChecks.push({
        nodeId: context.node.id,
        blockerId,
        completedStatus: completed.status,
        advancedRevision: advanced.revision,
      });
    }
    if (this.failOn === context.node.id) {
      throw new Error(`integration executor failed on ${context.node.id}`);
    }
    return { content: `done:${context.node.id}` };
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

describe("agent team task DAG (integration, RAM adapter)", () => {
  let bus: EventBus;
  let teams: TeamTaskService;
  let alias: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    teams = new TeamTaskService();
    alias = `harness-team-integration-${randomUUID()}`;
    await teams.initialize({ adapter: "ram", alias, waitTimeoutMs: 2000 });
  });

  afterEach(() => {
    teams.dispose();
    Adapter.unregister(alias);
    bus.clear();
  });

  it("executes a three-node DAG to completion and observes dependency changes", async () => {
    const teamId = "team-integration-dag";
    const executor = new DagExecutor(teams);
    const runner = new TeamRunner(teams, { waitTimeoutMs: 5000 });
    const completedChanges = new Map<string, number>();

    const dispose = bus.register<TeamTaskChange>(
      TEAM_TASK_CHANGE_CHANNEL,
      "emit",
      (change) => {
        if (change.task.status === "completed") {
          completedChanges.set(change.task.id, change.task.revision);
        }
      }
    );

    try {
      const result = await runner.run({
        teamId,
        nodes: [node("A"), node("B", ["A"]), node("C", ["B"])],
        actorId: "tester",
        isLead: true,
        executor,
      });

      expect(executor.order).toEqual(["A", "B", "C"]);
      expect(Object.keys(result.results).sort()).toEqual(["A", "B", "C"]);
      expect(result.results.A.content).toBe("done:A");
      expect(result.results.B.content).toBe("done:B");
      expect(result.results.C.content).toBe("done:C");

      expect(executor.dependencyChecks.map((check) => check.nodeId)).toEqual([
        "B",
        "C",
      ]);
      expect(
        executor.dependencyChecks.map((check) => check.blockerId)
      ).toEqual(["A", "B"]);
      for (const check of executor.dependencyChecks) {
        expect(check.completedStatus).toBe("completed");
        expect(check.advancedRevision).toBeGreaterThan(1);
      }

      const tasks = await teams.listTasks(teamId);
      expect(tasks).toHaveLength(3);
      expect(tasks.every((task) => task.status === "completed")).toBe(true);

      expect([...completedChanges.keys()].sort()).toEqual(["A", "B", "C"]);
    } finally {
      dispose();
    }
  });

  it("terminates a failed-node run cleanly with a structured TeamRunError", async () => {
    const teamId = "team-integration-fail";
    const executor = new DagExecutor(teams, "f1");
    const runner = new TeamRunner(teams, { waitTimeoutMs: 5000 });

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);

    try {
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
      expect(failure.completed).not.toContain("f1");
      expect(failure.completed).not.toContain("f2");

      expect(executor.order).toEqual(["f1"]);

      const tasks = await teams.listTasks(teamId);
      const byId = new Map(tasks.map((task) => [task.id, task]));
      expect(byId.get("f1")?.status).toBe("pending");
      expect(byId.get("f2")?.status).toBe("pending");

      await tick(100);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
