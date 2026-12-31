import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type { BoardColumnService } from "../../../../src/backend/core/board/BoardColumnService";
import type { BoardColumnDefinition } from "../../../../src/backend/core/board/columns";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import "../../../../src/backend/core/cost/CostService";
import { TASK_STATUSES } from "../../../../src/backend/core/task/types";
import { projectCost } from "../../../../src/backend/core/task/cost";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeRuns {
  started: Array<{ runId: string }> = [];
  views = new Map<string, any>();
  active = new Set<string>();
  counter = 0;

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.started.push({ runId });
    const view = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 3,
        maxChildren: 3,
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
    this.active.add(runId);
    return view;
  }

  async continueRun() {
    throw new Error("No continue is expected in this test");
  }

  async cancel(runId: string) {
    const cancelled = this.active.delete(runId);
    return { runId, cancelled };
  }

  async get(runId: string) {
    return this.views.get(runId);
  }

  onRunEnd() {
    return () => undefined;
  }
}

const WIP: BoardColumnDefinition = {
  id: "acme:wip",
  title: "Doing",
  status: "in_progress",
  order: 35,
  origin: "plugin",
  pluginId: "acme",
};

const REVIEW: BoardColumnDefinition = {
  id: "acme:qa",
  title: "QA",
  status: "in_review",
  order: 45,
  origin: "plugin",
  pluginId: "acme",
};

async function failure(
  run: () => Promise<unknown>
): Promise<{ code: number; message: string }> {
  try {
    await run();
  } catch (error: any) {
    return { code: error?.code, message: String(error?.message ?? error) };
  }
  throw new Error("Expected the operation to fail");
}

function contributionOf(column: BoardColumnDefinition): Record<string, unknown> {
  return {
    kind: "boardColumn",
    pluginId: column.pluginId,
    id: column.id.split(":").slice(1).join(":"),
    title: column.title,
    accepts: column.status,
    order: column.order,
    ...(column.sourceId ? { sourceId: column.sourceId } : {}),
  };
}

describe("board columns over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let columns: BoardColumnService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agentId: string;
  let stop: () => void;
  let contributed: unknown[];

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-columns");
    columns = Service.get<BoardColumnService>("harness-board-columns");
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const agent = await profiles.create({
      name: "Worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    agentId = agent.id;
    runs = new FakeRuns();
    flow = new TaskFlowService();
    stop = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (profiles.runtimeForRun as any)(id, place, ...args),
      } as any,
      permissions: {
        approveAgentStart: async (
          mode: string | undefined,
          approve?: () => Promise<unknown>
        ) => {
          if ((mode === "auto" || mode === "full") && approve) await approve();
        },
      },
      sessions: { isClosing: () => false } as any,
    });
    contributed = [];
    columns.useContributed(() => contributed);
  });

  afterEach(async () => {
    stop();
    await unit.dispose();
  });

  it("a column of a plugin is among the base ones and each card is in one", async () => {
    contributed.push(contributionOf(REVIEW));
    const task = await unit.tasks.create({ title: "Card", status: "in_review" });

    const view = await unit.board.view({});
    expect(view.columns.map((column) => column.id)).toEqual([
      "backlog",
      "todo",
      "in_progress",
      "in_review",
      "acme:qa",
      "blocked",
      "done",
    ]);
    const qa = view.columns.find((column) => column.id === "acme:qa");
    expect(qa).toMatchObject({
      title: "QA",
      status: "in_review",
      statuses: ["in_review"],
      origin: "plugin",
      total: 0,
      tasks: [],
    });
    const holders = view.columns.filter((column) =>
      column.tasks.some((card) => card.id === task.id)
    );
    expect(holders.map((column) => column.id)).toEqual(["in_review"]);
    expect(
      view.columns.reduce((sum, column) => sum + column.total, 0)
    ).toBe(1);
  });

  it("a drop does the move of the status and keeps the column", async () => {
    contributed.push(contributionOf(WIP));
    const task = await unit.tasks.create({
      title: "Card",
      status: "todo",
      agentProfileId: agentId,
    });

    const moved = await flow.move(task.id, "in_progress", {
      by: "person",
      column: { id: WIP.id, status: WIP.status, title: WIP.title, origin: WIP.origin },
    });

    expect(moved.status).toBe("in_progress");
    expect(moved.columnId).toBe("acme:wip");
    expect(runs.started).toHaveLength(1);
    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.columnId).toBe("acme:wip");
    const view = await unit.board.view({});
    expect(
      view.columns
        .filter((column) => column.tasks.some((card) => card.id === task.id))
        .map((column) => column.id)
    ).toEqual(["acme:wip"]);
  });

  it("a drop into a blocked column waits for the reason of the column", async () => {
    const blockedColumn: BoardColumnDefinition = {
      id: "acme:design",
      title: "Blocked on design",
      status: "blocked",
      order: 55,
      origin: "plugin",
      pluginId: "acme",
    };
    contributed.push(contributionOf(blockedColumn));
    const task = await unit.tasks.create({
      title: "Card",
      status: "todo",
      agentProfileId: agentId,
    });

    const moved = await flow.move(task.id, "blocked", {
      by: "person",
      column: {
        id: blockedColumn.id,
        status: blockedColumn.status,
        title: blockedColumn.title,
        origin: blockedColumn.origin,
      },
    });

    expect(moved.status).toBe("blocked");
    expect(moved.columnId).toBe("acme:design");
    expect(moved.waiting).toMatchObject({
      who: "person",
      why: "Blocked on design",
    });

    const core = await unit.tasks.create({
      title: "Core card",
      status: "todo",
      agentProfileId: agentId,
    });
    const coreMoved = await flow.move(core.id, "blocked", {
      by: "person",
      column: {
        id: "blocked",
        status: "blocked",
        title: "Blocked",
        origin: "core",
      },
    });
    expect(coreMoved.status).toBe("blocked");
    expect(coreMoved.columnId).toBe("blocked");
    expect(coreMoved.waiting).toMatchObject({
      who: "person",
      why: "Moved by a person",
    });
  });

  it("a refused start stores no column", async () => {
    contributed.push(contributionOf(WIP));
    const task = await unit.tasks.create({ title: "No agent", status: "todo" });

    await expect(
      flow.move(task.id, "in_progress", {
        by: "person",
        column: { id: WIP.id, status: WIP.status, title: WIP.title, origin: WIP.origin },
      })
    ).rejects.toThrow();

    const stored = await unit.tasks.get(task.id);
    expect(stored.status).toBe("todo");
    expect(stored.columnId).toBeUndefined();
    expect(runs.started).toHaveLength(0);
  });

  it("another column of the same status changes the place only", async () => {
    const planned: BoardColumnDefinition = {
      id: "acme:planned",
      title: "Planned",
      status: "todo",
      order: 15,
      origin: "plugin",
      pluginId: "acme",
    };
    contributed.push(contributionOf(planned));
    const task = await unit.tasks.create({
      title: "Card",
      status: "todo",
      agentProfileId: agentId,
    });
    await unit.tasks.place(task.id, { columnId: "todo", status: "todo" });

    const moved = await flow.move(task.id, "todo", {
      by: "person",
      column: {
        id: planned.id,
        status: planned.status,
        title: planned.title,
        origin: planned.origin,
      },
    });

    expect(moved.status).toBe("todo");
    expect(moved.columnId).toBe("acme:planned");
    expect(moved.holder).toBeUndefined();
    expect(runs.started).toHaveLength(0);
  });

  it("a new status forgets the column", async () => {
    contributed.push(contributionOf(WIP));
    const task = await unit.tasks.create({
      title: "Card",
      status: "todo",
      agentProfileId: agentId,
    });
    await unit.tasks.place(task.id, { columnId: "todo", status: "todo" });

    const moved = await unit.tasks.transition(task.id, "in_progress");

    expect(moved.status).toBe("in_progress");
    expect(moved.columnId).toBeUndefined();
    expect((await unit.tasks.get(task.id)).columnId).toBeUndefined();
  });

  it("a settle to another status forgets the column and the same status keeps it", async () => {
    const task = await unit.tasks.create({
      title: "Card",
      status: "in_progress",
      agentProfileId: agentId,
    });
    await unit.tasks.place(task.id, {
      columnId: WIP.id,
      status: "in_progress",
    });

    const kept = await unit.tasks.settle(task.id, { attempts: 1 });
    expect(kept.attempts).toBe(1);
    expect(kept.status).toBe("in_progress");
    expect(kept.columnId).toBe("acme:wip");

    const cleared = await unit.tasks.settle(task.id, { status: "todo" });
    expect(cleared.status).toBe("todo");
    expect(cleared.columnId).toBeUndefined();
    expect((await unit.tasks.get(task.id)).columnId).toBeUndefined();
  });

  it("a column with no valid status is left out with one warning", async () => {
    contributed.push({
      kind: "boardColumn",
      pluginId: "acme",
      id: "broken",
      title: "Broken",
      accepts: "nowhere",
      order: 20,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const first = await columns.list({});
      const second = await columns.list({});
      expect(first.map((column) => column.id)).toEqual([
        "backlog",
        "todo",
        "in_progress",
        "in_review",
        "blocked",
        "done",
      ]);
      expect(second.map((column) => column.id)).toEqual(
        first.map((column) => column.id)
      );
      expect(
        warn.mock.calls.filter((args) =>
          args.map(String).join(" ").includes("broken")
        )
      ).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("two malformed contributions are each left out with one warning", async () => {
    contributed.push(null, 42);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await columns.list({});
      await columns.list({});
      expect(
        warn.mock.calls.filter((args) =>
          args.map(String).join(" ").includes("not an object")
        )
      ).toHaveLength(2);
    } finally {
      warn.mockRestore();
    }
  });

  it("two moves at once never leave a column of another status", async () => {
    contributed.push(contributionOf(WIP));
    for (let round = 0; round < 20; round += 1) {
      const task = await unit.tasks.create({
        title: `Card ${round}`,
        status: "todo",
        agentProfileId: agentId,
      });

      await Promise.allSettled([
        flow.move(task.id, "in_progress", {
          by: "person",
          column: { id: WIP.id, status: WIP.status, title: WIP.title, origin: WIP.origin },
        }),
        flow.move(task.id, "todo", {
          by: "person",
          column: { id: "todo", status: "todo", title: "To Do", origin: "core" },
        }),
      ]);

      const stored = await unit.tasks.get(task.id);
      if (stored.status === "in_progress") {
        expect(stored.columnId).toBe("acme:wip");
      } else {
        expect(stored.status).toBe("todo");
        expect(stored.columnId).toBe("todo");
      }
    }
  });

  it("a card returns when the plugin of its column is on again", async () => {
    contributed.push(contributionOf(WIP));
    const task = await unit.tasks.create({
      title: "Card",
      status: "todo",
      agentProfileId: agentId,
    });
    await flow.move(task.id, "in_progress", {
      by: "person",
      column: { id: WIP.id, status: WIP.status, title: WIP.title, origin: WIP.origin },
    });

    contributed.splice(0);
    columns.changed();
    const without = await unit.board.view({});
    expect(
      without.columns
        .filter((column) => column.tasks.some((card) => card.id === task.id))
        .map((column) => column.id)
    ).toEqual(["in_progress"]);
    expect((await unit.tasks.get(task.id)).columnId).toBe("acme:wip");

    contributed.push(contributionOf(WIP));
    columns.changed();
    const again = await unit.board.view({});
    expect(
      again.columns
        .filter((column) => column.tasks.some((card) => card.id === task.id))
        .map((column) => column.id)
    ).toEqual(["acme:wip"]);
  });
  it("a column belongs to one project or to all", async () => {
    const onlyA = await columns.create({
      projectId: "project-a",
      title: "A only",
      status: "todo",
    });
    const every = await columns.create({ title: "Everywhere", status: "blocked" });

    const idsA = (await columns.all({ projectId: "project-a" })).map((c) => c.id);
    const idsB = (await columns.all({ projectId: "project-b" })).map((c) => c.id);
    const idsAll = (await columns.all({})).map((c) => c.id);

    expect(idsA).toContain(onlyA.id);
    expect(idsA).toContain(every.id);
    expect(idsB).not.toContain(onlyA.id);
    expect(idsB).toContain(every.id);
    expect(idsAll).not.toContain(onlyA.id);
    expect(idsAll).toContain(every.id);
  });

  it("changes over any column hold for its scope and can be undone", async () => {
    contributed.push(contributionOf(REVIEW));
    const scopeA = { projectId: "project-a" };
    const scopeB = { projectId: "project-b" };

    const renamed = await columns.change("todo", {
      projectId: "project-a",
      title: "  Queue  ",
    });
    expect(renamed).toMatchObject({ id: "todo", title: "Queue", revision: 1 });
    expect((await columns.find("todo", scopeA)).title).toBe("Queue");
    expect((await columns.find("todo", scopeB)).title).toBe("To Do");

    const hidden = await columns.change(REVIEW.id, {
      projectId: "project-a",
      hidden: true,
    });
    expect(hidden.hidden).toBe(true);
    expect((await columns.list(scopeA)).map((c) => c.id)).not.toContain(REVIEW.id);
    expect((await columns.list(scopeB)).map((c) => c.id)).toContain(REVIEW.id);

    const sourced = await columns.change("todo", {
      projectId: "project-a",
      source: "local",
    });
    expect(sourced.sourceId).toBe("local");
    const cleared = await columns.change("todo", {
      projectId: "project-a",
      source: null,
    });
    expect(cleared.sourceId).toBeUndefined();
    await columns.change("todo", { projectId: "project-a", source: "local" });
    const clearedEmpty = await columns.change("todo", {
      projectId: "project-a",
      source: "",
    });
    expect(clearedEmpty.sourceId).toBeUndefined();

    const sourcedOwn = await columns.create({
      projectId: "project-a",
      title: "Sourced",
      status: "done",
      source: "local",
    });
    expect(sourcedOwn).toMatchObject({
      sourceId: "local",
      origin: "person",
    });

    const visibleA = (await columns.list(scopeA)).map((c) => c.id);
    const ordered = await columns.order({
      projectId: "project-a",
      ids: ["done", ...visibleA.filter((id) => id !== "done")],
    });
    expect(ordered[0]).toMatchObject({ id: "done", order: 10 });
    expect((await columns.find("done", scopeB)).order).toBe(60);

    const own = await columns.create({
      projectId: "project-a",
      title: "Mine",
      status: "blocked",
    });
    const changedOwn = await columns.change(own.id, {
      projectId: "project-a",
      title: "Mine 2",
      source: "local",
    });
    expect(changedOwn).toMatchObject({
      id: own.id,
      title: "Mine 2",
      sourceId: "local",
      origin: "person",
    });

    expect(await columns.remove("todo", scopeA)).toEqual({
      id: "todo",
      reset: true,
    });
    expect((await columns.find("todo", scopeA)).title).toBe("To Do");
    expect(await columns.remove(REVIEW.id, scopeA)).toEqual({
      id: REVIEW.id,
      reset: true,
    });
    expect((await columns.list(scopeA)).map((c) => c.id)).toContain(REVIEW.id);
    expect(await columns.remove(own.id, scopeA)).toEqual({
      id: own.id,
      reset: false,
    });
    expect((await columns.all(scopeA)).map((c) => c.id)).not.toContain(own.id);
  });

  it("the last visible column of a status stays", async () => {
    for (const status of TASK_STATUSES) {
      const scope = { projectId: `last-${status}` };
      if (status === "cancelled") {
        const own = await columns.create({
          projectId: scope.projectId,
          title: "Dropped",
          status: "cancelled",
        });
        const hidden = await columns.change(own.id, {
          projectId: scope.projectId,
          hidden: true,
        });
        expect(hidden.hidden).toBe(true);
        expect(
          await columns.remove(own.id, scope)
        ).toEqual({ id: own.id, reset: false });
        continue;
      }
      const refused = await failure(() =>
        columns.change(status, { projectId: scope.projectId, hidden: true })
      );
      expect(refused.code).toBe(409);
      expect(refused.message).toContain(
        `Something must hold the cards that are "${status}"`
      );
    }
  });

  it("deleting a column keeps its cards", async () => {
    const own = await columns.create({
      title: "Working",
      status: "in_progress",
    });
    const taskIds: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const task = await unit.tasks.create({
        title: `Card ${index}`,
        status: "in_progress",
        agentProfileId: agentId,
      });
      await flow.move(task.id, "in_progress", {
        by: "person",
        column: {
          id: own.id,
          status: own.status,
          title: own.title,
          origin: own.origin,
        },
      });
      taskIds.push(task.id);
    }
    const before = await unit.board.view({});
    expect(before.columns.find((c) => c.id === own.id)?.total).toBe(3);

    expect(await columns.remove(own.id, {})).toEqual({
      id: own.id,
      reset: false,
    });

    const after = await unit.board.view({});
    expect(after.columns.find((c) => c.id === own.id)).toBeUndefined();
    expect(after.columns.find((c) => c.id === "in_progress")?.total).toBe(3);
    const stored = (await unit.tasks.list({})).filter((task) =>
      taskIds.includes(task.id)
    );
    expect(stored).toHaveLength(3);
  });

  it("the row of the project wins over the one of all", async () => {
    await columns.change("todo", { title: "All queue", source: "local" });
    await columns.change("todo", { projectId: "project-a", title: "A queue" });

    const inA = await columns.find("todo", { projectId: "project-a" });
    const inB = await columns.find("todo", { projectId: "project-b" });
    expect(inA).toMatchObject({
      title: "A queue",
      sourceId: "local",
      revision: 1,
    });
    expect(inB).toMatchObject({
      title: "All queue",
      sourceId: "local",
      revision: 0,
    });

    const visibleA = (await columns.list({ projectId: "project-a" })).map(
      (c) => c.id
    );
    await columns.order({
      projectId: "project-a",
      ids: ["todo", ...visibleA.filter((id) => id !== "todo")],
    });
    expect((await columns.find("todo", { projectId: "project-a" })).order).toBe(10);
    expect((await columns.find("todo", { projectId: "project-b" })).order).toBe(20);
  });

  it("two creations at once are both kept", async () => {
    const [first, second] = await Promise.all([
      columns.create({ title: "One", status: "todo" }),
      columns.create({ title: "Two", status: "todo" }),
    ]);
    expect(first.id).not.toBe(second.id);
    const found = (await columns.list({}))
      .filter((c) => c.id === first.id || c.id === second.id)
      .sort((left, right) => left.order - right.order);
    expect(found.map((c) => c.id)).toEqual([first.id, second.id]);
    expect(found.map((c) => c.order)).toEqual([70, 80]);
  });

  it("with the plugin of the only visible column off, the base one comes back with its cards, and hides again when the plugin returns", async () => {
    const planned: BoardColumnDefinition = {
      id: "acme:planned",
      title: "Planned",
      status: "todo",
      order: 15,
      origin: "plugin",
      pluginId: "acme",
    };
    contributed.push(contributionOf(planned));
    await columns.change("todo", { hidden: true });
    const card = await unit.tasks.create({ title: "Card", status: "todo" });

    let view = await unit.board.view({});
    expect(view.columns.find((c) => c.id === "acme:planned")?.total).toBe(1);

    contributed.splice(0);
    columns.changed();
    const list = await columns.list({});
    expect(list.find((c) => c.id === "todo")).toMatchObject({
      id: "todo",
      forced: true,
    });
    view = await unit.board.view({});
    expect(view.columns.find((c) => c.id === "todo")?.total).toBe(1);
    expect(view.columns.find((c) => c.id === "acme:planned")).toBeUndefined();

    contributed.push(contributionOf(planned));
    columns.changed();
    const again = await columns.list({});
    expect(again.find((c) => c.id === "todo")).toBeUndefined();
    view = await unit.board.view({});
    expect(view.columns.find((c) => c.id === "todo")).toBeUndefined();
    expect(view.columns.find((c) => c.id === "acme:planned")?.total).toBe(1);
    expect((await unit.tasks.get(card.id)).status).toBe("todo");
  });

  it("the cost of today is of the scope", async () => {
    const cost = Service.get<CostService>("harness-cost");
    const bus = new EventBus();
    bus.clear();
    const dispose = cost.initialize({ alias: unit.alias, bus });
    try {
      const main = await unit.tasks.create({ title: "Lead", status: "todo" });
      await unit.tasks.settle(main.id, { sessionId: "session-lead" });
      const other = await unit.tasks.create({ title: "Other", status: "todo" });
      await unit.tasks.settle(other.id, { sessionId: "session-other" });
      const price = { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "USD" };
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 10, outputTokens: 0 },
        sessionId: "session-lead",
        pricing: price,
        createdAt: Date.now(),
      });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 99, outputTokens: 0 },
        sessionId: "session-other",
        pricing: price,
        createdAt: Date.now(),
      });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 50, outputTokens: 0 },
        sessionId: "session-lead",
        pricing: price,
        createdAt: Date.now() - 48 * 60 * 60 * 1000,
      });
      const view = await unit.board.view({ sessionId: "session-lead" });
      expect(view.costToday).toEqual({
        amounts: [{ amount: 10, currency: "USD" }],
        priceKnown: true,
      });
    } finally {
      await dispose();
    }
  });

  it("two currencies are two amounts", async () => {
    const cost = Service.get<CostService>("harness-cost");
    const bus = new EventBus();
    bus.clear();
    const dispose = cost.initialize({ alias: unit.alias, bus });
    try {
      const task = await unit.tasks.create({ title: "Spend", status: "todo" });
      await unit.tasks.settle(task.id, { sessionId: "session-currencies" });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 5, outputTokens: 0 },
        sessionId: "session-currencies",
        pricing: { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "USD" },
        createdAt: Date.now(),
      });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 3, outputTokens: 0 },
        sessionId: "session-currencies",
        pricing: { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "EUR" },
        createdAt: Date.now(),
      });
      cost.record({
        provider: "mock",
        model: "unpriced",
        usage: { inputTokens: 4, outputTokens: 0 },
        sessionId: "session-currencies",
        createdAt: Date.now(),
      });
      const view = await unit.board.view({ sessionId: "session-currencies" });
      expect(view.costToday).toEqual({
        amounts: [
          { amount: 3, currency: "EUR" },
          { amount: 5, currency: "USD" },
        ],
        priceKnown: false,
      });
    } finally {
      await dispose();
    }
  });

  it("a failure of the cost store is not hidden as zero", async () => {
    const cost = Service.get<CostService>("harness-cost");
    const bus = new EventBus();
    bus.clear();
    const dispose = cost.initialize({ alias: unit.alias, bus });
    const saved = vi.spyOn(cost, "saved").mockRejectedValueOnce(new Error("cost store down"));
    try {
      await unit.tasks.create({ title: "Card", status: "todo" });
      await expect(unit.board.view({})).rejects.toThrow("cost store down");
      expect(saved).toHaveBeenCalledTimes(1);
    } finally {
      saved.mockRestore();
      await dispose();
    }
  });

  it("the card has its subtasks and its start", async () => {
    const parent = await unit.tasks.create({ title: "Parent", status: "todo" });
    await unit.tasks.create({ title: "Child done", status: "done", parentId: parent.id });
    await unit.tasks.create({ title: "Child todo", status: "todo", parentId: parent.id });
    const started = await unit.tasks.transition(parent.id, "in_progress");
    expect(typeof started.startedAt).toBe("number");
    expect(started.startedAt).toBeGreaterThan(0);
    const listed = await unit.tasks.list({ status: "in_progress" });
    const view = listed.find((task) => task.id === parent.id);
    expect(view?.subtasks).toEqual({ done: 1, total: 2 });
    const left = await unit.tasks.transition(parent.id, "todo");
    expect(left.startedAt).toBeUndefined();
    const settled = await unit.tasks.settle(parent.id, { status: "in_progress" });
    expect(typeof settled.startedAt).toBe("number");
    const cleared = await unit.tasks.settle(parent.id, { status: "todo" });
    expect(cleared.startedAt).toBeUndefined();
  });

  it("a card that waits has the estimate of the graph, and one with a cost has none", async () => {
    const cost = Service.get<CostService>("harness-cost");
    const bus = new EventBus();
    bus.clear();
    const dispose = cost.initialize({ alias: unit.alias, bus });
    try {
      const price = { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "USD" };
      const finished = await unit.tasks.create({
        title: "Done",
        status: "done",
        agentProfileId: agentId,
      });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 10, outputTokens: 0 },
        taskId: finished.id,
        pricing: price,
        createdAt: Date.now(),
      });
      const waiting = await unit.tasks.create({
        title: "Waiting",
        status: "todo",
        agentProfileId: agentId,
      });
      const spending = await unit.tasks.create({
        title: "Spending",
        status: "todo",
        agentProfileId: agentId,
      });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 4, outputTokens: 0 },
        taskId: spending.id,
        pricing: price,
        createdAt: Date.now(),
      });
      const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
      const other = await profiles.create({
        name: "Other",
        persona: "Has no finished task.",
        provider: "mock",
        model: "mock-model",
        tools: [],
      });
      const unknown = await unit.tasks.create({
        title: "No mean",
        status: "todo",
        agentProfileId: other.id,
      });
      const tasks = await unit.tasks.list({});
      const rows = await cost.all();
      const expected = projectCost(waiting.id, tasks, rows, Date.now());
      expect(expected.known).toBe(true);
      expect(expected.left).toBeGreaterThan(0);
      const view = await unit.board.view({});
      const cards = view.columns.flatMap((column) => column.tasks);
      expect(cards.find((task) => task.id === waiting.id)?.costEstimate).toEqual({
        amount: expected.left,
        currency: "USD",
      });
      expect(cards.find((task) => task.id === spending.id)?.costEstimate).toBeUndefined();
      expect(cards.find((task) => task.id === unknown.id)?.costEstimate).toBeUndefined();
      const column = view.columns.find((entry) =>
        entry.tasks.some((task) => task.id === waiting.id)
      );
      const page = await unit.board.columnTasks(column!.id, {});
      expect(page.tasks.find((task) => task.id === waiting.id)?.costEstimate).toEqual({
        amount: expected.left,
        currency: "USD",
      });
      const second = await unit.tasks.create({
        title: "Done in euro",
        status: "done",
        agentProfileId: agentId,
      });
      cost.record({
        provider: "mock",
        model: "m",
        usage: { inputTokens: 5, outputTokens: 0 },
        taskId: second.id,
        pricing: { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "EUR" },
        createdAt: Date.now(),
      });
      const mixed = await unit.board.view({});
      const mixedCards = mixed.columns.flatMap((entry) => entry.tasks);
      expect(mixedCards.find((task) => task.id === waiting.id)?.costEstimate).toBeUndefined();
    } finally {
      await dispose();
    }
  });

  it("the card has its time, its checks, its reviews and the comments of its ticket", async () => {
    const clock = vi.spyOn(Date, "now");
    try {
      const start = 1_700_000_000_000;
      clock.mockReturnValue(start);
      const task = await unit.tasks.create({
        title: "Tracked",
        status: "todo",
        agentProfileId: agentId,
        comments: 7,
      });
      expect(task.comments).toBe(7);
      const threadBefore = await unit.tasks.wholeThread(task.id);
      const updated = await unit.tasks.update(task.id, { comments: 9 });
      expect(updated.comments).toBe(9);
      expect((await unit.tasks.wholeThread(task.id)).length).toBe(
        threadBefore.length
      );
      await unit.tasks.transition(task.id, "in_progress");
      await unit.tasks.say({
        taskId: task.id,
        kind: "check",
        author: "program",
        text: "unit",
        facts: { name: "unit", result: "pass" },
      });
      await unit.tasks.say({
        taskId: task.id,
        kind: "check",
        author: "program",
        text: "lint",
        facts: { name: "lint", result: "fail" },
      });
      await unit.tasks.say({
        taskId: task.id,
        kind: "verdict",
        author: "agent-a",
        text: "changes",
        facts: { verdict: "changes", round: 1 },
      });
      await unit.tasks.say({
        taskId: task.id,
        kind: "verdict",
        author: "agent-a",
        text: "approve",
        facts: { verdict: "approve", round: 2 },
      });
      clock.mockReturnValue(start + 42 * 60_000);
      const reviewed = await unit.tasks.settle(task.id, { status: "in_review" });
      expect(reviewed.status).toBe("in_review");
      expect(reviewed.startedAt).toBeUndefined();
      expect(reviewed.workedMs).toBe(42 * 60_000);
      expect(reviewed.standing).toEqual({
        checks: { passed: 1, total: 2 },
        reviews: { approved: 1, changes: 0 },
      });
      expect(reviewed.comments).toBe(9);
      const view = await unit.board.view({});
      const card = view.columns
        .flatMap((column) => column.tasks)
        .find((entry) => entry.id === task.id);
      expect(card?.workedMs).toBe(42 * 60_000);
      expect(card?.standing).toEqual(reviewed.standing);
      expect(card?.comments).toBe(9);
      const restarted = await unit.tasks.settle(task.id, { status: "in_progress" });
      expect(restarted.startedAt).toBe(start + 42 * 60_000);
      expect(restarted.standing).toBeUndefined();
      expect(restarted.workedMs).toBe(42 * 60_000);
      const settledAgain = await unit.tasks.settle(task.id, { status: "in_review" });
      expect(settledAgain.status).toBe("in_review");
      expect(settledAgain.standing).toBeUndefined();
      const cleared = await unit.tasks.update(task.id, { comments: null });
      expect(cleared.comments).toBeUndefined();
      expect((await unit.tasks.get(task.id)).comments).toBeUndefined();
    } finally {
      clock.mockRestore();
    }
  });

  it("labels are limited and kept", async () => {
    const created = await unit.tasks.create({
      title: "Labeled",
      labels: [" qa ", "ui", "qa"],
    });
    expect(created.labels).toEqual(["qa", "ui"]);
    const updated = await unit.tasks.update(created.id, { labels: [" ui ", "a11y"] });
    expect(updated.labels).toEqual(["ui", "a11y"]);
    expect((await failure(() =>
      unit.tasks.create({
        title: "Too many",
        labels: Array.from({ length: 21 }, (_, index) => `l${index}`),
      })
    )).code).toBe(400);
    expect((await failure(() =>
      unit.tasks.create({ title: "Too long", labels: ["x".repeat(61)] })
    )).code).toBe(400);
    expect((await failure(() =>
      unit.tasks.create({ title: "Blank", labels: ["  "] })
    )).code).toBe(400);
  });

  it("finished cards are put away with what is below them, and come back", async () => {
    const done1 = await unit.tasks.create({ title: "Done one", status: "done" });
    const doneChild = await unit.tasks.create({
      title: "Done child",
      status: "done",
      parentId: done1.id,
    });
    const done2 = await unit.tasks.create({ title: "Done two", status: "done" });
    const done3 = await unit.tasks.create({ title: "Cancelled three", status: "cancelled" });
    const openParent = await unit.tasks.create({ title: "Open parent", status: "done" });
    const openChild = await unit.tasks.create({
      title: "Open child",
      status: "todo",
      parentId: openParent.id,
    });
    const count = await unit.tasks.archive(
      [done1.id, done2.id, done3.id, openParent.id],
      true
    );
    expect(count).toBe(4);
    const onBoard = await unit.board.view({});
    const onBoardIds = onBoard.columns.flatMap((column) => column.tasks.map((task) => task.id));
    expect(onBoardIds).not.toContain(done1.id);
    expect(onBoardIds).not.toContain(doneChild.id);
    expect(onBoardIds).not.toContain(done2.id);
    expect(onBoardIds).not.toContain(done3.id);
    expect(onBoardIds).toContain(openParent.id);
    expect(onBoardIds).toContain(openChild.id);
    expect(await unit.tasks.archive([openParent.id], true)).toBe(0);

    const away = await unit.board.view({ archived: true });
    const awayIds = away.columns.flatMap((column) => column.tasks.map((task) => task.id));
    expect(awayIds).toEqual(expect.arrayContaining([done1.id, doneChild.id, done2.id]));
    expect(awayIds).not.toContain(openParent.id);
    expect((await unit.tasks.get(done3.id)).archivedAt).toBeDefined();

    expect(await unit.tasks.archive([done1.id], false)).toBe(2);
    const back = await unit.board.view({});
    const backIds = back.columns.flatMap((column) => column.tasks.map((task) => task.id));
    expect(backIds).toEqual(expect.arrayContaining([done1.id, doneChild.id]));
    const stillAway = await unit.board.view({ archived: true });
    const stillAwayIds = stillAway.columns.flatMap((column) => column.tasks.map((task) => task.id));
    expect(stillAwayIds).not.toContain(done1.id);
    expect(stillAwayIds).not.toContain(doneChild.id);
    expect(stillAwayIds).toContain(done2.id);
    expect((await unit.tasks.get(done3.id)).archivedAt).toBeDefined();
  });

  it("a row over a column of a plugin that is off waits for it", async () => {
    contributed.push(contributionOf(REVIEW));
    await columns.change(REVIEW.id, {
      title: "QA hand",
      hidden: true,
      expectedRevision: 0,
    });

    contributed.splice(0);
    columns.changed();
    expect((await columns.all({})).some((c) => c.id === REVIEW.id)).toBe(false);
    expect((await columns.list({})).some((c) => c.id === REVIEW.id)).toBe(false);

    contributed.push(contributionOf(REVIEW));
    columns.changed();
    const qa = (await columns.all({})).find((c) => c.id === REVIEW.id);
    expect(qa).toMatchObject({
      title: "QA hand",
      hidden: true,
      revision: 1,
    });
    expect((await columns.list({})).some((c) => c.id === REVIEW.id)).toBe(false);
  });
});
