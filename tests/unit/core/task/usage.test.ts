import "reflect-metadata";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import type { CostGroup } from "../../../../src/backend/core/cost/days";
import { orchestrationUsage } from "../../../../src/backend/core/task/usage";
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
    kind: "work",
    revision: 1,
    acceptance: [],
    ...overrides,
  } as TaskView;
}

const total = (rows: readonly CostGroup[]): number =>
  rows.reduce((sum, group) => sum + group.totalCost, 0);
const by = (rows: readonly CostGroup[], field: "taskId" | "agentId" | "model"): number => {
  const sums = new Map<string | undefined, number>();
  for (const group of rows) {
    sums.set(group[field], (sums.get(group[field]) ?? 0) + group.totalCost);
  }
  return [...sums.values()].reduce((sum, value) => sum + value, 0);
};

describe("orchestration usage (unit)", () => {
  it("each row once, by task and by agent", () => {
    const tasks = [
      task({
        id: "main-1",
        sessionId: "lead",
        agentProfileId: "lead-agent",
        createdAt: new Date(2026, 11, 10, 9, 0).getTime(),
      }),
      task({
        id: "worker-1",
        parentId: "main-1",
        sessionId: "worker-run",
        runId: "run-1",
        agentProfileId: "worker-agent",
        createdAt: new Date(2026, 11, 10, 9, 5).getTime(),
      }),
      task({
        id: "main-2",
        sessionId: "lead",
        agentProfileId: "lead-agent",
        createdAt: new Date(2026, 11, 10, 11, 0).getTime(),
      }),
    ];
    const rows = [
      // The lead's call before the first main task went to main-1.
      row({
        id: "r1",
        sessionId: "lead",
        agentId: "lead-agent",
        totalCost: 2,
        createdAt: new Date(2026, 11, 10, 8, 0).getTime(),
      }),
      row({ id: "r2", taskId: "worker-1", sessionId: "worker-run", agentId: "worker-agent", totalCost: 1.5 }),
      // The call that made the second main task goes to main-2.
      row({
        id: "r3",
        sessionId: "lead",
        agentId: "lead-agent",
        totalCost: 0.5,
        createdAt: new Date(2026, 11, 10, 12, 0).getTime(),
      }),
      // A row of both the lead conversation and a task counts once.
      row({ id: "r4", sessionId: "lead", taskId: "worker-1", agentId: "worker-agent", totalCost: 0.5 }),
      // A call of another conversation, with no task of this orchestration, does not count.
      row({ id: "r5", sessionId: "someone-else", agentId: "other", totalCost: 99 }),
    ];
    const usage = orchestrationUsage({
      sessionId: "lead",
      rows,
      tasks,
      reports: new Map([["worker-1", 2]]),
    });

    expect(total(usage.rows)).toBeCloseTo(4.5);
    expect(by(usage.rows, "taskId")).toBeCloseTo(total(usage.rows));
    expect(by(usage.rows, "agentId")).toBeCloseTo(total(usage.rows));
    expect(by(usage.rows, "model")).toBeCloseTo(total(usage.rows));
    expect(usage.tasks).toEqual([
      { taskId: "main-1", title: "main-1", status: "todo", reports: 0, rounds: 0 },
      { taskId: "worker-1", title: "worker-1", status: "todo", reports: 2, rounds: 0 },
      { taskId: "main-2", title: "main-2", status: "todo", reports: 0, rounds: 0 },
    ]);
    // The calls of the lead were split between the two main tasks.
    const taskIds = usage.rows.map((group) => group.taskId);
    expect(taskIds).toContain("main-1");
    expect(taskIds).toContain("main-2");
  });

  it("a conversation with no task keeps its calls without a task", () => {
    const usage = orchestrationUsage({
      sessionId: "lead",
      rows: [row({ id: "r1", sessionId: "lead", totalCost: 1 })],
      tasks: [],
      reports: new Map(),
    });
    expect(usage.rows).toHaveLength(1);
    expect(usage.rows[0].taskId).toBeUndefined();
    expect(usage.tasks).toEqual([]);
    expect(usage.finished).toBe(0);
    expect(usage.costPerFinished).toBeUndefined();
  });

  it("two currencies are not summed", () => {
    const tasks = [task({ id: "main", sessionId: "lead", status: "done" })];
    const usage = orchestrationUsage({
      sessionId: "lead",
      rows: [
        row({ id: "r1", taskId: "main", currency: "USD", totalCost: 1 }),
        row({ id: "r2", taskId: "main", currency: "EUR", totalCost: 2 }),
      ],
      tasks,
      reports: new Map(),
    });
    expect(usage.rows.map((group) => group.currency).sort()).toEqual(["EUR", "USD"]);
    expect(usage.finished).toBe(1);
    expect(usage.costPerFinished).toBeUndefined();
  });

  it("an unknown price says so", () => {
    const tasks = [task({ id: "main", sessionId: "lead", status: "done" })];
    const usage = orchestrationUsage({
      sessionId: "lead",
      rows: [
        row({ id: "r1", taskId: "main", priceKnown: true, totalCost: 1 }),
        row({ id: "r2", taskId: "main", priceKnown: false, totalCost: 0 }),
      ],
      tasks,
      reports: new Map(),
    });
    expect(usage.rows.some((group) => group.priceKnown === false)).toBe(true);
    expect(usage.costPerFinished).toBeUndefined();
    expect(usage.finished).toBe(1);
  });

  it("the reviews and the lead count", () => {
    const tasks = [
      task({ id: "main", sessionId: "lead", agentProfileId: "lead-agent" }),
      task({
        id: "worker",
        parentId: "main",
        sessionId: "worker-run",
        runId: "run-1",
        agentProfileId: "worker-agent",
      }),
    ];
    const usage = orchestrationUsage({
      sessionId: "lead",
      rows: [
        row({ id: "lead-call", sessionId: "lead", agentId: "lead-agent", totalCost: 1 }),
        row({
          id: "worker-call",
          taskId: "worker",
          sessionId: "worker-run",
          agentId: "worker-agent",
          totalCost: 1,
        }),
        row({
          id: "review-call",
          taskId: "worker",
          sessionId: "review-run",
          agentId: "reviewer-agent",
          totalCost: 1,
        }),
      ],
      tasks,
      reports: new Map(),
    });
    expect(total(usage.rows)).toBeCloseTo(3);
    const agents = usage.rows.map((group) => group.agentId).sort();
    expect(agents).toEqual(["lead-agent", "reviewer-agent", "worker-agent"]);
    expect(by(usage.rows, "agentId")).toBeCloseTo(total(usage.rows));
  });

  it("a divided task is not counted as finished twice", () => {
    const tasks = [
      task({ id: "main", sessionId: "lead", status: "done" }),
      task({ id: "left", parentId: "main", status: "done" }),
      task({ id: "right", parentId: "main", status: "done" }),
      task({ id: "open", parentId: "main", status: "todo" }),
    ];
    const usage = orchestrationUsage({
      sessionId: "lead",
      rows: [
        row({ id: "r1", taskId: "main", totalCost: 3 }),
        row({ id: "r2", taskId: "left", totalCost: 2 }),
        row({ id: "r3", taskId: "right", totalCost: 1 }),
      ],
      tasks,
      reports: new Map(),
    });
    expect(usage.finished).toBe(2);
    expect(usage.costPerFinished).toEqual({ amount: 3, currency: "USD" });
  });
});
