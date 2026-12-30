import "reflect-metadata";
import { agentActivity } from "../../../../src/backend/core/task/agentActivity";
import type { TaskView } from "../../../../src/backend/core/task/types";
import { describe, expect, it } from "vitest";

function task(overrides: Partial<TaskView> & { id: string }): TaskView {
  return {
    title: overrides.id,
    status: "todo",
    priority: "medium",
    source: "local",
    order: 0,
    createdAt: 1000,
    updatedAt: 1000,
    kind: "work",
    revision: 0,
    acceptance: [],
    agentProfileId: "agent-a",
    ...overrides,
  };
}

describe("agentActivity (unit)", () => {
  const idle = { running: false, asked: false };

  it("follows each line of the rule", () => {
    const working = task({ id: "w", status: "in_progress", lastActivityAt: 2000 });
    expect(
      agentActivity("agent-a", [], { running: true, asked: false })
    ).toEqual({ state: "works" });
    expect(agentActivity("agent-a", [working], idle)).toEqual({
      state: "works",
      on: "w",
    });
    expect(
      agentActivity(
        "agent-a",
        [
          task({
            id: "r",
            status: "in_review",
            agentProfileId: "agent-b",
            waiting: { on: "reviewer", who: "agent-a", why: "review" },
          }),
        ],
        idle
      )
    ).toEqual({ state: "works", on: "r" });
    expect(
      agentActivity(
        "agent-a",
        [task({ id: "q", status: "in_review", waiting: { on: "person", who: "person", why: "approval" } })],
        idle
      )
    ).toEqual({ state: "waits", on: "q" });
    expect(
      agentActivity("agent-a", [task({ id: "b", status: "blocked" })], idle)
    ).toEqual({ state: "waits", on: "b" });
    expect(
      agentActivity("agent-a", [task({ id: "p", status: "in_progress" })], idle)
    ).toEqual({ state: "waits", on: "p" });
    expect(agentActivity("agent-a", [], { running: false, asked: true })).toEqual({
      state: "waits",
    });
    expect(agentActivity("agent-a", [task({ id: "t", status: "todo" })], idle)).toEqual({
      state: "rests",
    });
    expect(
      agentActivity("agent-a", [task({ id: "o", status: "in_progress", lastActivityAt: 1, agentProfileId: "agent-b" })], idle)
    ).toEqual({ state: "rests" });
  });

  it("a holder with no run is not work", () => {
    const held = task({
      id: "held",
      status: "in_progress",
      holder: "agent-a",
      updatedAt: 5000,
    });
    expect(agentActivity("agent-a", [held], idle)).toEqual({
      state: "waits",
      on: "held",
    });
  });

  it("two at once keeps the order of the rule and the one changed last", () => {
    const older = task({ id: "old", status: "in_progress", lastActivityAt: 1500, updatedAt: 2000 });
    const newer = task({ id: "new", status: "in_progress", lastActivityAt: 1600, updatedAt: 3000 });
    expect(agentActivity("agent-a", [older, newer], { running: false, asked: true })).toEqual({
      state: "works",
      on: "new",
    });
    expect(agentActivity("agent-a", [older, newer], idle)).toEqual({
      state: "works",
      on: "new",
    });
    const sameTime = task({ id: "a", status: "in_progress", lastActivityAt: 100, updatedAt: 3000 });
    const sameUpdateLaterActivity = task({
      id: "b",
      status: "in_progress",
      lastActivityAt: 200,
      updatedAt: 3000,
    });
    expect(agentActivity("agent-a", [sameTime, sameUpdateLaterActivity], idle)).toEqual({
      state: "works",
      on: "b",
    });
    const waitOld = task({ id: "w1", status: "blocked", updatedAt: 1000 });
    const waitNew = task({ id: "w2", status: "in_review", updatedAt: 4000 });
    expect(agentActivity("agent-a", [waitOld, waitNew], idle)).toEqual({
      state: "waits",
      on: "w2",
    });
  });
});
