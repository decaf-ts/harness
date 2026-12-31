import { describe, expect, it } from "vitest";
import {
  chainStop,
  countChain,
  type ChainLimits,
} from "../../../../src/backend/core/task/chain";
import type {
  TaskMessageView,
  TaskView,
} from "../../../../src/backend/core/task/types";

const LIMITS: ChainLimits = {
  depth: 4,
  requests: 24,
  turns: 48,
  total: 300,
  failures: 5,
};

function task(partial: Partial<TaskView> & { id: string }): TaskView {
  return {
    title: partial.id,
    status: "todo",
    priority: "medium",
    source: "local",
    order: 0,
    createdAt: 1_000,
    updatedAt: 1_000,
    kind: "talk",
    revision: 1,
    acceptance: [],
    ...partial,
  } as TaskView;
}

function report(
  id: string,
  taskId: string,
  createdAt: number
): TaskMessageView {
  return {
    id,
    taskId,
    kind: "report",
    author: "agent",
    text: "An answer",
    createdAt,
  };
}

describe("countChain", () => {
  it("the depth", () => {
    const count = { requests: 0, turns: 0, total: 0, failures: 0 };
    expect(chainStop("talk", 4, count, LIMITS)).toBeUndefined();
    expect(chainStop("code", 4, count, LIMITS)).toBeUndefined();
    expect(chainStop("talk", 5, count, LIMITS)).toBe(
      "This is agent 5 of a line of requests, and the limit is 4. Do it yourself, or answer with what is missing."
    );
    expect(chainStop("code", 5, count, LIMITS)).toBe(
      "This is agent 5 of a line of requests, and the limit is 4. Do it yourself, or answer with what is missing."
    );
    expect(chainStop("plan", 99, count, LIMITS)).toBeUndefined();
  });

  it("requests and turns since the last finished task", () => {
    const tasks = [
      task({
        id: "done-card",
        kind: "code",
        status: "done",
        doneAt: 2_000,
        updatedAt: 5_000,
        createdAt: 500,
      }),
      task({ id: "old-talk", status: "done", createdAt: 1_500, updatedAt: 1_600 }),
      task({ id: "new-talk", status: "in_progress", createdAt: 2_100 }),
      task({ id: "later-talk", status: "todo", createdAt: 2_200 }),
    ];
    const reports = [
      report("r-old", "old-talk", 1_700),
      report("r-new-1", "new-talk", 2_300),
      report("r-new-2", "new-talk", 2_400),
      report("r-card", "done-card", 2_500),
    ];
    const count = countChain(tasks, reports);
    expect(count.requests).toBe(2);
    expect(count.turns).toBe(2);
    expect(count.total).toBe(4);
  });

  it("the turns in all", () => {
    const tasks = [
      task({
        id: "card",
        kind: "work",
        status: "done",
        doneAt: 9_000,
        updatedAt: 9_000,
        createdAt: 100,
      }),
      task({ id: "talk", status: "done", createdAt: 200, updatedAt: 10_000 }),
    ];
    const reports = [
      report("r1", "card", 300),
      report("r2", "card", 400),
      report("r3", "talk", 500),
    ];
    const count = countChain(tasks, reports);
    expect(count.total).toBe(3);
    const atLimit = chainStop("talk", 0, count, { ...LIMITS, total: 3 });
    expect(atLimit).toBe(
      "This request already took 3 turns, the most it may take. Give the person what you have and ask whether to go on."
    );
    const plan = chainStop("plan", 0, count, { ...LIMITS, total: 3 });
    expect(plan).toBe(
      "This request already took 3 turns, the most it may take. Give the person what you have and ask whether to go on."
    );
    expect(chainStop("plan", 0, count, { ...LIMITS, total: 4 })).toBeUndefined();
  });

  it("failures in a row", () => {
    const tasks = [
      task({
        id: "good",
        status: "done",
        updatedAt: 1_000,
        endedBy: undefined,
      }),
      task({
        id: "failed-1",
        status: "done",
        updatedAt: 2_000,
        endedBy: "failed",
      }),
      task({
        id: "stopped",
        status: "cancelled",
        updatedAt: 3_000,
        endedBy: "stopped",
      }),
      task({
        id: "card",
        kind: "code",
        status: "done",
        updatedAt: 4_000,
        doneAt: 4_000,
      }),
      task({
        id: "failed-2",
        status: "done",
        updatedAt: 5_000,
        endedBy: "failed",
      }),
      task({ id: "open", status: "in_progress", updatedAt: 6_000 }),
    ];
    expect(countChain(tasks, []).failures).toBe(2);
    const count = countChain(tasks, []);
    expect(chainStop("talk", 0, count, { ...LIMITS, failures: 2 })).toBe(
      "The last 2 requests failed. Tell the person what failed and ask how to go on."
    );
    expect(chainStop("code", 0, count, { ...LIMITS, failures: 2 })).toBe(
      "The last 2 requests failed. Tell the person what failed and ask how to go on."
    );
    expect(
      chainStop("plan", 0, count, { ...LIMITS, failures: 2 })
    ).toBeUndefined();
  });

  it("an answer is no progress", () => {
    const tasks = [
      task({
        id: "card",
        kind: "work",
        status: "done",
        doneAt: 1_000,
        updatedAt: 1_000,
        createdAt: 100,
      }),
      task({
        id: "answered",
        status: "done",
        doneAt: 8_000,
        updatedAt: 8_000,
        createdAt: 200,
        endedBy: undefined,
      }),
      task({ id: "talk", status: "todo", createdAt: 2_000, updatedAt: 2_000 }),
    ];
    const reports = [
      report("before-answer", "answered", 500),
      report("after-answer", "answered", 9_000),
      report("talk-report", "talk", 9_100),
    ];
    const count = countChain(tasks, reports);
    expect(count.requests).toBe(1);
    expect(count.turns).toBe(2);
    expect(count.total).toBe(3);
  });

  it("counts a finished task without doneAt by its updatedAt", () => {
    const tasks = [
      task({
        id: "card",
        kind: "work",
        status: "done",
        updatedAt: 3_000,
        createdAt: 100,
      }),
      task({ id: "after", status: "todo", createdAt: 3_100 }),
      task({ id: "before", status: "todo", createdAt: 2_900 }),
    ];
    const count = countChain(tasks, []);
    expect(count.requests).toBe(1);
  });

  it("requests and turns without a finished task", () => {
    const count = { requests: 24, turns: 48, total: 0, failures: 0 };
    expect(chainStop("talk", 0, count, LIMITS)).toBe(
      "You and the agents below made 24 requests and finished no task. Give the person what you have and ask whether to go on."
    );
    expect(chainStop("code", 0, count, LIMITS)).toBeUndefined();
    const turnsOnly = { requests: 0, turns: 48, total: 0, failures: 0 };
    expect(chainStop("talk", 0, turnsOnly, LIMITS)).toBe(
      "You and the agents below took 48 turns and finished no task. Give the person what you have and ask whether to go on."
    );
    expect(chainStop("code", 0, turnsOnly, LIMITS)).toBeUndefined();
  });

  it("two limits at once give the first of the list", () => {
    const all = { requests: 24, turns: 48, total: 300, failures: 5 };
    expect(chainStop("talk", 5, all, LIMITS)).toContain("This is agent 5");
    expect(chainStop("code", 5, all, LIMITS)).toContain("This is agent 5");
    expect(chainStop("talk", 1, all, LIMITS)).toContain("already took 300 turns");
    expect(
      chainStop("talk", 1, { ...all, total: 1 }, LIMITS)
    ).toContain("The last 5 requests failed");
    expect(
      chainStop("talk", 1, { requests: 24, turns: 48, total: 0, failures: 5 }, LIMITS)
    ).toContain("The last 5 requests failed");
    expect(
      chainStop("talk", 1, { requests: 24, turns: 48, total: 0, failures: 0 }, LIMITS)
    ).toContain("made 24 requests");
    expect(
      chainStop("talk", 1, { requests: 0, turns: 48, total: 0, failures: 0 }, LIMITS)
    ).toContain("took 48 turns");
    expect(
      chainStop(
        "talk",
        1,
        { requests: 24, turns: 48, total: 300, failures: 5 },
        { ...LIMITS, total: 10 }
      )
    ).toBe(
      "This request already took 10 turns, the most it may take. Give the person what you have and ask whether to go on."
    );
  });
});
