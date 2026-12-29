import "reflect-metadata";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import {
  rowsOfTree,
  sumCost,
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
});
