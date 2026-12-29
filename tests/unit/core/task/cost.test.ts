import "reflect-metadata";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import {
  projectCost,
  rowsOfTree,
  sumCost,
  sumProjections,
  taskOfRow,
} from "../../../../src/backend/core/task/cost";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { describe, expect, it } from "vitest";

function row(overrides: Partial<CostRow> = {}): CostRow {
  return {
    id: overrides.id ?? "row-1",
    provider: "mock",
    model: "mock-model",
    inputTokens: 10,
    outputTokens: 5,
    totalCost: 1,
    currency: "USD",
    priceKnown: true,
    createdAt: new Date(2026, 11, 10, 12, 0).getTime(),
    ...overrides,
  } as CostRow;
}

function task(overrides: Partial<TaskView> & { id: string }): TaskView {
  return {
    title: overrides.id,
    status: "todo",
    priority: "medium",
    source: "manual",
    order: 0,
    createdAt: new Date(2026, 11, 10, 10, 0).getTime(),
    updatedAt: new Date(2026, 11, 10, 10, 0).getTime(),
    kind: "general",
    revision: 1,
    acceptance: [],
    ...overrides,
  } as TaskView;
}

describe("task cost helpers (unit)", () => {
  it("a row of the lead goes to the main task that was open", () => {
    const tasks = [
      task({
        id: "main-1",
        sessionId: "lead",
        createdAt: new Date(2026, 11, 10, 9, 0).getTime(),
      }),
      task({
        id: "worker",
        parentId: "main-1",
        sessionId: "worker-run",
        runId: "run-w",
        createdAt: new Date(2026, 11, 10, 9, 5).getTime(),
      }),
      task({
        id: "main-2",
        sessionId: "lead",
        createdAt: new Date(2026, 11, 10, 11, 0).getTime(),
      }),
    ];
    const early = row({
      sessionId: "lead",
      createdAt: new Date(2026, 11, 10, 10, 0).getTime(),
    });
    const late = row({
      id: "row-2",
      sessionId: "lead",
      createdAt: new Date(2026, 11, 10, 12, 0).getTime(),
    });
    const first = row({
      id: "row-3",
      sessionId: "lead",
      createdAt: new Date(2026, 11, 10, 8, 0).getTime(),
    });

    expect(taskOfRow(early, tasks)).toBe("main-1");
    expect(taskOfRow(late, tasks)).toBe("main-2");
    expect(taskOfRow(first, tasks)).toBe("main-1");
    expect(taskOfRow(row({ sessionId: "other" }), tasks)).toBeUndefined();
    expect(taskOfRow(row({ taskId: "missing" }), tasks)).toBeUndefined();
  });

  it("the tree has the reviews and the lead", () => {
    const tasks = [
      task({ id: "root", sessionId: "lead" }),
      task({ id: "child", parentId: "root", runId: "run-c" }),
      task({ id: "other" }),
    ];
    const rows = [
      row({ id: "lead", sessionId: "lead" }),
      row({ id: "review", taskId: "child" }),
      row({ id: "other", taskId: "other" }),
    ];

    expect(rowsOfTree("root", rows, tasks).map((entry) => entry.id)).toEqual([
      "lead",
      "review",
    ]);
    expect(rowsOfTree("child", rows, tasks).map((entry) => entry.id)).toEqual([
      "review",
    ]);
  });

  it("two currencies are not summed", () => {
    const line = sumCost([
      row({ id: "a", totalCost: 2, currency: "USD", inputTokens: 100, outputTokens: 20 }),
      row({ id: "b", totalCost: 7, currency: "EUR", inputTokens: 1, outputTokens: 2 }),
    ]);
    expect(line.cost).toBe(2);
    expect(line.currency).toBe("USD");
    expect(line.inputTokens).toBe(101);
    expect(line.outputTokens).toBe(22);
    expect(line.calls).toBe(2);
    expect(line.priceKnown).toBe(false);
    expect(sumCost([row({ priceKnown: false })]).priceKnown).toBe(false);
    expect(sumCost([])).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      calls: 0,
      cost: 0,
      priceKnown: true,
    });
  });

  it("about what is left, from the finished tasks of the same agents", () => {
    const now = new Date(2026, 11, 20, 12, 0).getTime();
    const day = 24 * 60 * 60 * 1000;
    const tasks = [
      task({ id: "main", status: "cancelled" }),
      task({
        id: "done-a",
        parentId: "main",
        agentProfileId: "agent-a",
        status: "done",
        updatedAt: now - 5 * day,
      }),
      task({
        id: "old-a",
        parentId: "main",
        agentProfileId: "agent-a",
        status: "done",
        updatedAt: now - 40 * day,
      }),
      task({ id: "open-1", parentId: "main", agentProfileId: "agent-a", status: "todo" }),
      task({ id: "open-2", parentId: "main", agentProfileId: "agent-a", status: "blocked" }),
      task({ id: "open-3", parentId: "main", agentProfileId: "agent-b", status: "todo" }),
    ];
    const rows = [
      row({ id: "done-a-row", taskId: "done-a", totalCost: 10, createdAt: now - 5 * day }),
      row({ id: "old-a-row", taskId: "old-a", totalCost: 100, createdAt: now - 40 * day }),
      row({ id: "open-1-row", taskId: "open-1", totalCost: 4 }),
      row({ id: "open-2-row", taskId: "open-2", totalCost: 15 }),
    ];
    const projection = projectCost("main", tasks, rows, now);
    expect(projection.known).toBe(true);
    expect(projection.spent).toBe(129);
    expect(projection.left).toBe(6);
    expect(projection.currency).toBe("USD");
    expect(projection.counted).toBe(2);
    expect(projection.uncounted).toBe(1);

    const leaf = projectCost("open-1", tasks, rows, now);
    expect(leaf.known).toBe(true);
    expect(leaf.spent).toBe(4);
    expect(leaf.left).toBe(6);
    expect(leaf.counted).toBe(1);
    expect(leaf.uncounted).toBe(0);

    const empty = projectCost("open-3", tasks, rows, now);
    expect(empty.known).toBe(false);
    expect(empty.left).toBeUndefined();
    expect(empty.counted).toBe(0);
    expect(empty.uncounted).toBe(1);

    const spentMore = projectCost("open-2", tasks, rows, now);
    expect(spentMore.known).toBe(true);
    expect(spentMore.left).toBe(0);

    const finished = projectCost("done-a", tasks, rows, now);
    expect(finished).toEqual({
      known: true,
      spent: 10,
      left: 0,
      currency: "USD",
      counted: 0,
      uncounted: 0,
    });
  });

  it("nothing to compare with, or two currencies, is not known", () => {
    const now = new Date(2026, 11, 20, 12, 0).getTime();
    const day = 24 * 60 * 60 * 1000;
    const tasks = [
      task({ id: "main", status: "cancelled" }),
      task({
        id: "done-a",
        parentId: "main",
        agentProfileId: "agent-a",
        status: "done",
        updatedAt: now - day,
      }),
      task({ id: "open-a", parentId: "main", agentProfileId: "agent-a", status: "todo" }),
    ];
    const rows = [
      row({ id: "done-row", taskId: "done-a", totalCost: 10, currency: "USD" }),
      row({ id: "open-row", taskId: "open-a", totalCost: 2, currency: "USD" }),
    ];
    expect(projectCost("main", tasks, rows, now).known).toBe(true);
    const eur = [
      row({ id: "done-row", taskId: "done-a", totalCost: 10, currency: "EUR" }),
      ...rows.slice(1),
    ];
    const mixed = projectCost("main", tasks, eur, now);
    expect(mixed.known).toBe(false);
    expect(mixed.left).toBeUndefined();
    expect(mixed.currency).toBeUndefined();
    expect(projectCost("main", tasks, [], now).known).toBe(false);
  });

  it("the sum of the branches is the one of the graph", () => {
    const now = new Date(2026, 11, 20, 12, 0).getTime();
    const day = 24 * 60 * 60 * 1000;
    const tasks = [
      task({ id: "main", status: "cancelled" }),
      task({ id: "branch-b", parentId: "main", status: "cancelled" }),
      task({ id: "branch-c", parentId: "main", status: "cancelled" }),
      task({
        id: "done-a",
        parentId: "branch-b",
        agentProfileId: "agent-a",
        status: "done",
        updatedAt: now - day,
      }),
      task({ id: "open-b", parentId: "branch-b", agentProfileId: "agent-a", status: "todo" }),
      task({ id: "open-c", parentId: "branch-c", agentProfileId: "agent-b", status: "todo" }),
    ];
    const rows = [
      row({ id: "done-row", taskId: "done-a", totalCost: 10 }),
      row({ id: "open-b-row", taskId: "open-b", totalCost: 4 }),
    ];
    const whole = projectCost("main", tasks, rows, now);
    const branchB = projectCost("branch-b", tasks, rows, now);
    const branchC = projectCost("branch-c", tasks, rows, now);
    const summed = sumProjections([branchB, branchC]);
    expect(whole.spent).toBe(14);
    expect(whole.known).toBe(true);
    expect(whole.left).toBe(6);
    expect(whole.counted).toBe(1);
    expect(whole.uncounted).toBe(1);
    expect(branchB.left).toBe(6);
    expect(branchC.known).toBe(false);
    expect(summed.spent).toBe(whole.spent);
    expect(summed.counted).toBe(whole.counted);
    expect(summed.uncounted).toBe(whole.uncounted);
    expect(summed.known).toBe(false);
    expect(summed.left).toBeUndefined();
    expect(sumProjections([branchB]).left).toBe(branchB.left);
  });
});
