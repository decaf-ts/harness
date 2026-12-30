import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { Adapter, Repository, type Repo } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { AdapterBoundModelService } from "../../../../src/backend/core/persistence/AdapterBoundModelService";
import { TaskError, TaskTransitionError } from "../../../../src/backend/core/task/errors";
import { TaskFlowService, type TaskFlowDependencies } from "../../../../src/backend/core/task/TaskFlowService";
import { TaskService } from "../../../../src/backend/core/task/TaskService";
import { TeamTask } from "../../../../src/backend/core/team/models";
import { TeamError } from "../../../../src/backend/core/team/errors";
import { TeamTaskService } from "../../../../src/backend/core/team/TeamTaskService";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function fakeRuns(): TaskFlowDependencies["runs"] {
  const unexpected = async (): Promise<never> => {
    throw new Error("No agentic run is expected in this test");
  };
  return {
    start: unexpected,
    continueRun: unexpected,
    cancel: unexpected,
    get: unexpected,
    onRunEnd: () => () => undefined,
  } as unknown as TaskFlowDependencies["runs"];
}

function listTaskId(teamId: string, id: string): string {
  return `list-${createHash("sha1").update(`${teamId}+${id}`).digest("hex")}`;
}

describe("team tasks kept as tasks of the kind list", () => {
  let alias: string;
  let service: TeamTaskService;
  let tasks: TaskService;
  let legacy: AdapterBoundModelService<TeamTask>;

  beforeEach(async () => {
    alias = `harness-team-slice20-${randomUUID()}`;
    const adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    service = new TeamTaskService();
    await service.initialize({ alias, waitTimeoutMs: 2000 });
    tasks = TaskService.over(alias);
    legacy = new AdapterBoundModelService(
      TeamTask,
      Repository.forModel<TeamTask, Repo<TeamTask>>(TeamTask, alias)
    );
  });

  afterEach(() => {
    service.dispose();
    Adapter.unregister(alias);
  });

  it("a list of a conversation is on no board and in no graph", async () => {
    const teamId = "team-list";
    const first = await service.createTask({
      teamId,
      id: "A",
      subject: "First",
      description: "first node",
      writeScopes: ["src/a"],
    });
    const second = await service.createTask({
      teamId,
      id: "B",
      subject: "Second",
      description: "second node",
      blockedBy: ["A"],
      ownerId: "agent-1",
      ownerName: "Agent One",
    });

    const rows = await tasks.listRows(teamId);
    expect(rows).toHaveLength(2);
    const rowA = rows.find((row) => row.list?.id === "A")!;
    const rowB = rows.find((row) => row.list?.id === "B")!;
    for (const row of rows) {
      expect(row.kind).toBe("list");
      expect(row.teamId).toBe(`list:${teamId}`);
      expect(row.priority).toBe("medium");
      expect(row.source).toBe("local");
      expect(row.order).toBe(0);
    }
    expect(rowA.id).toBe(listTaskId(teamId, "A"));
    expect(rowA.title).toBe("First");
    expect(rowA.description).toBe("first node");
    expect(rowA.status).toBe("todo");
    expect(rowA.revision).toBe(first.revision);
    expect(rowA.createdAt).toBeGreaterThan(0);
    expect(rowA.updatedAt).toBeGreaterThan(0);
    expect(rowA.list).toEqual({ id: "A", needs: [] });
    expect(rowA.writeScopes).toEqual(["src/a"]);
    expect(rowB.id).toBe(listTaskId(teamId, "B"));
    expect(rowB.list).toEqual({ id: "B", needs: ["A"] });
    expect(rowB.holder).toBe("agent-1");
    expect(rowB.assignee).toBe("Agent One");
    expect(rowB.revision).toBe(second.revision);

    expect(await tasks.list()).toEqual([]);
    expect((await tasks.columns()).flatMap((column) => column.tasks)).toEqual(
      []
    );
    expect(await tasks.graph()).toMatchObject({
      nodes: [],
      edges: [],
      order: [],
    });
    const asked = await tasks.list({ kinds: ["list"] });
    expect(asked.map((view) => view.id).sort()).toEqual(
      rows.map((row) => row.id).sort()
    );

    await service.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 1,
      action: "claim",
      actorId: "worker",
    });
    await service.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 2,
      action: "complete",
      actorId: "worker",
    });
    expect((await tasks.listRows(teamId)).map((row) => row.status).sort()).toEqual([
      "done",
      "todo",
    ]);
  });

  it("the rows of before show once, before and after they change, and also when the service starts again", async () => {
    const teamId = "team-old";
    await legacy.create(
      new TeamTask({
        id: "old-1",
        teamId,
        revision: 1,
        subject: "Old task",
        description: "saved before tasks",
        status: "pending",
        blockedBy: [],
        writeScopes: [],
        createdAt: 1,
        updatedAt: 1,
      })
    );

    const before = await service.listTasks(teamId);
    expect(before.map((task) => [task.id, task.status, task.revision])).toEqual([
      ["old-1", "pending", 1],
    ]);

    const claimed = await service.updateTask({
      teamId,
      taskId: "old-1",
      expectedRevision: 1,
      action: "claim",
      actorId: "tester",
    });
    expect(claimed.status).toBe("in_progress");
    expect(claimed.revision).toBe(2);
    const after = await service.listTasks(teamId);
    expect(after.map((task) => [task.id, task.status, task.revision])).toEqual([
      ["old-1", "in_progress", 2],
    ]);
    const rows = await tasks.listRows(teamId);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(listTaskId(teamId, "old-1"));
    expect(rows[0].status).toBe("in_progress");
    const oldRow = await legacy.read("old-1");
    expect(oldRow.status).toBe("pending");
    expect(oldRow.revision).toBe(1);

    service.dispose();
    service = new TeamTaskService();
    await service.initialize({ alias, waitTimeoutMs: 2000 });
    const restarted = await service.listTasks(teamId);
    expect(
      restarted.map((task) => [task.id, task.status, task.revision])
    ).toEqual([["old-1", "in_progress", 2]]);
    expect((await tasks.listRows(teamId)).map((row) => row.id)).toEqual([
      listTaskId(teamId, "old-1"),
    ]);
  });

  it("a row of before that was deleted does not come back", async () => {
    const teamId = "team-deleted";
    await legacy.create(
      new TeamTask({
        id: "old-del",
        teamId,
        revision: 1,
        subject: "Old deleted",
        description: "deleted before tasks",
        status: "pending",
        blockedBy: [],
        writeScopes: [],
        createdAt: 1,
        updatedAt: 1,
      })
    );

    const deleted = await service.updateTask({
      teamId,
      taskId: "old-del",
      expectedRevision: 1,
      action: "delete",
      actorId: "tester",
      isLead: true,
    });
    expect(deleted.status).toBe("deleted");
    expect(await service.listTasks(teamId)).toEqual([]);
    expect((await service.getTask(teamId, "old-del")).status).toBe("deleted");
    const rows = await tasks.listRows(teamId);
    expect(rows.map((row) => [row.list?.id, row.status])).toEqual([
      ["old-del", "cancelled"],
    ]);
    expect((await legacy.read("old-del")).status).toBe("pending");

    service.dispose();
    service = new TeamTaskService();
    await service.initialize({ alias, waitTimeoutMs: 2000 });
    expect(await service.listTasks(teamId)).toEqual([]);
    expect((await service.getTask(teamId, "old-del")).status).toBe("deleted");
    const error = await service
      .updateTask({
        teamId,
        taskId: "old-del",
        expectedRevision: 2,
        action: "claim",
        actorId: "tester",
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TeamError);
    expect((error as TeamError).teamCode).toBe("TEAM_TASK_DELETED");
  });

  it("a finished row keeps its owner, who may reopen it", async () => {
    const teamId = "team-owner";
    await service.createTask({
      teamId,
      id: "A",
      subject: "Owned node",
      description: "node with an owner",
      ownerId: "worker",
      ownerName: "Worker",
    });
    await service.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 1,
      action: "claim",
      actorId: "worker",
    });
    const completed = await service.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 2,
      action: "complete",
      actorId: "worker",
    });
    expect(completed.status).toBe("completed");
    expect(completed.ownerId).toBe("worker");
    expect(completed.ownerName).toBe("Worker");
    const row = (await tasks.listRows(teamId))[0];
    expect(row.status).toBe("done");
    expect(row.holder).toBe("worker");
    expect(row.assignee).toBe("Worker");

    const refused = await service
      .updateTask({
        teamId,
        taskId: "A",
        expectedRevision: 3,
        action: "reopen",
        actorId: "other",
      })
      .catch((caught: unknown) => caught);
    expect(refused).toBeInstanceOf(TeamError);
    expect((refused as TeamError).teamCode).toBe("TEAM_TASK_UNAUTHORIZED");

    const reopened = await service.updateTask({
      teamId,
      taskId: "A",
      expectedRevision: 3,
      action: "reopen",
      actorId: "worker",
    });
    expect(reopened.status).toBe("pending");
    expect(reopened.ownerId).toBeUndefined();
    const updated = (await tasks.listRows(teamId))[0];
    expect(updated.status).toBe("todo");
    expect(updated.holder).toBeUndefined();
  });

  it("two lists do not mix", async () => {
    await service.createTask({
      teamId: "team-a",
      id: "A",
      subject: "Team A node",
      description: "first list",
    });
    await service.createTask({
      teamId: "team-b",
      id: "A",
      subject: "Team B node",
      description: "second list",
    });
    const rowsA = await tasks.listRows("team-a");
    const rowsB = await tasks.listRows("team-b");
    expect(rowsA.map((row) => row.title)).toEqual(["Team A node"]);
    expect(rowsB.map((row) => row.title)).toEqual(["Team B node"]);
    expect(rowsA[0].id).not.toBe(rowsB[0].id);
    expect((await tasks.listRows()).map((row) => row.id).sort()).toEqual(
      [rowsA[0].id, rowsB[0].id].sort()
    );

    await service.updateTask({
      teamId: "team-b",
      taskId: "A",
      expectedRevision: 1,
      action: "claim",
      actorId: "tester",
    });
    expect((await service.getTask("team-a", "A")).status).toBe("pending");
    expect((await service.getTask("team-b", "A")).status).toBe("in_progress");

    const error = await service.waitForChange("A", { timeoutMs: 10 }).catch(
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(TeamError);
    expect((error as TeamError).teamCode).toBe("TEAM_INVALID_ARGUMENT");
  });

  it("a team with the same id as a list does not mix", async () => {
    await service.createTask({
      teamId: "team-x",
      id: "A",
      subject: "List row",
      description: "row of the list",
    });
    const card = await tasks.create({ title: "Team card" });
    await tasks.settle(card.id, { teamId: "team-x" });
    const prefixed = await tasks.create({ title: "Prefixed card" });
    await tasks.settle(prefixed.id, { teamId: "list:team-x" });

    const listed = await service.listTasks("team-x");
    expect(listed.map((task) => task.id)).toEqual(["A"]);
    expect((await tasks.listRows("team-x")).map((row) => row.title)).toEqual([
      "List row",
    ]);
    const board = await tasks.list();
    expect(board.map((task) => task.title).sort()).toEqual([
      "Prefixed card",
      "Team card",
    ]);
  });

  it("a plan cannot write a row of the kind list", async () => {
    const parent = await tasks.create({ title: "Parent card" });
    const error = await tasks
      .plan({
        parentId: parent.id,
        items: [
          {
            key: "a",
            title: "List child",
            agentProfileId: "agent-1",
            kind: "list",
          },
        ],
        owner: {
          requesterSessionId: "session-1",
          teamId: "team-1",
          worktrees: false,
        },
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TaskError);
    expect((error as TaskError).code).toBe(400);
    expect((error as TaskError).message).toContain("list");
    expect(await tasks.listRows()).toEqual([]);
  });

  it("a row of a list is not started nor approved", async () => {
    const teamId = "team-flow";
    await service.createTask({
      teamId,
      id: "A",
      subject: "Flow row",
      description: "row the flow refuses",
    });
    const row = (await tasks.listRows(teamId))[0];
    const flow = new TaskFlowService();
    const stop = flow.initialize({
      tasks,
      runs: fakeRuns(),
      profiles: {},
      sessions: {},
    } as unknown as TaskFlowDependencies);
    const actions: Array<[string, () => Promise<unknown>]> = [
      ["start", () => flow.start(row.id, { by: "person" })],
      ["retry", () => flow.retry(row.id, { by: "person" })],
      ["approve", () => flow.approve(row.id, { by: "person" })],
      [
        "requestChanges",
        () => flow.requestChanges(row.id, { by: "person", text: "fix it" }),
      ],
      ["message", () => flow.message(row.id, { author: "person", text: "hi" })],
      ["move", () => flow.move(row.id, "in_review", { by: "person" })],
      ["stop", () => flow.stop(row.id, { by: "person" })],
      ["review", () => flow.review(row.id, { by: "person" })],
      ["cancel", () => flow.cancel(row.id, { by: "person" })],
    ];
    try {
      for (const [name, action] of actions) {
        const error = await action().catch((caught: unknown) => caught);
        expect(error, name).toBeInstanceOf(TaskTransitionError);
        expect((error as TaskTransitionError).code, name).toBe(409);
        expect((error as TaskTransitionError).message, name).toContain(
          "This row is of the list of a conversation"
        );
      }
      const stored = await tasks.get(row.id);
      expect(stored.status).toBe("todo");
      expect((await tasks.listRows(teamId))[0].status).toBe("todo");
      expect(await tasks.listRows(teamId)).toHaveLength(1);
    } finally {
      stop();
    }
  });
});
