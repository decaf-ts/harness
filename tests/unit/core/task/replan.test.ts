import "reflect-metadata";
import {
  diffPlan,
  type PlanCurrent,
  type PlanTask,
} from "../../../../src/backend/core/task/replan";
import { describe, expect, it } from "vitest";

function current(overrides: Partial<PlanCurrent> & { id: string; title: string }): PlanCurrent {
  return {
    status: "todo",
    priority: "medium",
    source: "local",
    order: 0,
    createdAt: 1,
    updatedAt: 1,
    kind: "work",
    revision: 0,
    acceptance: [],
    needs: [],
    ...overrides,
  } as PlanCurrent;
}

const proposed = (overrides: Partial<PlanTask> & { title: string }): PlanTask => ({
  description: "Do it",
  agentProfileId: "agent-a",
  ...overrides,
});

describe("diffPlan", () => {
  it("adds, changes and cancels", () => {
    const rows = [
      current({ id: "a", title: "Alpha", description: "Do it", agentProfileId: "agent-a" }),
      current({ id: "b", title: "Beta", description: "Do it", agentProfileId: "agent-a" }),
      current({ id: "c", title: "Gamma" }),
    ];
    const diff = diffPlan(rows, [
      proposed({ id: "a", title: "Alpha" }),
      proposed({ id: "b", title: "Beta two", description: "Changed", needs: ["Alpha"] }),
      proposed({ title: "Delta" }),
    ]);
    expect(diff.keep).toEqual(["a"]);
    expect(diff.change).toEqual([
      {
        id: "b",
        title: "Beta two",
        before: { title: "Beta", description: "Do it", needs: [] },
        after: { title: "Beta two", description: "Changed", needs: ["Alpha"] },
      },
    ]);
    expect(diff.cancel).toEqual([{ id: "c", title: "Gamma" }]);
    expect(diff.add).toEqual([proposed({ title: "Delta" })]);
  });

  it.each([
    ["ended", { status: "done" as const }, proposed({ title: "Same", description: "Other" })],
    ["has a run", { runId: "run-1" }, proposed({ title: "Same", description: "Other" })],
    ["has a holder", { holder: "flow-1" }, proposed({ title: "Same", description: "Other" })],
    ["has subtasks", { hasSubtasks: true }, proposed({ title: "Same", description: "Other" })],
    ["in progress", { status: "in_progress" as const }, proposed({ title: "Same", description: "Other" })],
    ["in review", { status: "in_review" as const }, proposed({ title: "Same", description: "Other" })],
  ])("never touches one that ran (%s)", (_name, patch, item) => {
    const row = current({ id: "a", title: "Same", ...patch });
    const changed = diffPlan([row], [item]);
    expect(changed.keep).toEqual(["a"]);
    expect(changed.change).toEqual([]);
    expect(changed.cancel).toEqual([]);
    expect(changed.add).toEqual([]);
    const leftOut = diffPlan([row], [proposed({ title: "Other" })]);
    expect(leftOut.keep).toEqual(["a"]);
    expect(leftOut.cancel).toEqual([]);
  });

  it("a new title is a new task", () => {
    const diff = diffPlan(
      [current({ id: "a", title: "Alpha", description: "Do it", agentProfileId: "agent-a" })],
      [
      proposed({ id: "a", title: "Alpha" }),
      proposed({ title: "Renamed" }),
    ]);
    expect(diff.keep).toEqual(["a"]);
    expect(diff.change).toEqual([]);
    expect(diff.add.map((task) => task.title)).toEqual(["Renamed"]);
  });

  it("an absent field keeps what it was", () => {
    const row = current({
      id: "a",
      title: "Alpha",
      description: "Original",
      acceptance: ["one"],
      priority: "high",
      agentProfileId: "worker",
      writeScopes: ["src/a.ts"],
      estimateMinutes: 30,
      needs: ["Need"],
    });
    const diff = diffPlan([row], [
      { id: "a", title: "Alpha new", agentProfileId: "worker" } as PlanTask,
    ]);
    expect(diff.change).toEqual([
      { id: "a", title: "Alpha new", before: { title: "Alpha" }, after: { title: "Alpha new" } },
    ]);
    const same = diffPlan([row], [
      { id: "a", title: "Alpha", agentProfileId: "worker" } as PlanTask,
    ]);
    expect(same.change).toEqual([]);
    expect(same.keep).toEqual(["a"]);
  });

  it("the token changes with any revision and with any need", () => {
    const base = [current({ id: "a", title: "Alpha", revision: 1, needs: ["Beta"] })];
    const token = diffPlan(base, []).token;
    expect(diffPlan(base, []).token).toBe(token);
    const revised = [current({ id: "a", title: "Alpha", revision: 2, needs: ["Beta"] })];
    expect(diffPlan(revised, []).token).not.toBe(token);
    const otherNeeds = [current({ id: "a", title: "Alpha", revision: 1, needs: ["Gamma"] })];
    expect(diffPlan(otherNeeds, []).token).not.toBe(token);
  });
});
