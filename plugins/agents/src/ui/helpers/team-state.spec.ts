/**
 * @module harness-agents/ui/helpers/team-state/spec
 * @summary The state of each agent of the team: who works, who waits and who rests.
 */
import type { TaskView } from "@decaf-ts/harness-core/ui/common";
import { describe, expect, it } from "vitest";
import { agentStates, relativeTime } from "./team-state";

function task(overrides: Partial<TaskView> & { id: string }): TaskView {
  return {
    title: overrides.id,
    status: "todo",
    priority: "medium",
    source: "local",
    order: 0,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe("agentStates", () => {
  it("a task in progress with activity is working, and the one changed last is the one shown", () => {
    const first = task({
      id: "t1",
      title: "First",
      status: "in_progress",
      agentProfileId: "a1",
      lastActivityAt: 5000,
      updatedAt: 2000,
    });
    const second = task({
      id: "t2",
      title: "Second",
      status: "in_progress",
      agentProfileId: "a1",
      lastActivityAt: 6000,
      updatedAt: 3000,
    });
    const [line] = agentStates({
      tasks: [first, second],
      members: ["a1"],
      leadAgentId: "lead",
      leadRunning: false,
    }).slice(1);
    expect(line).toEqual({
      agentId: "a1",
      state: "works",
      task: { id: "t2", title: "Second" },
      lastActivityAt: 6000,
    });
  });

  it("the reviewer of a task works on it, and another agent waiting for the reviewer waits", () => {
    const review = task({
      id: "t1",
      title: "Review me",
      status: "in_review",
      agentProfileId: "worker",
      waiting: { on: "reviewer", who: "reviewer", why: "Review, round 1" },
    });
    const lines = agentStates({
      tasks: [review],
      members: ["worker", "reviewer"],
      leadAgentId: "lead",
      leadRunning: false,
    });
    expect(lines.find((line) => line.agentId === "reviewer")).toEqual({
      agentId: "reviewer",
      state: "works",
      task: { id: "t1", title: "Review me" },
    });
    expect(lines.find((line) => line.agentId === "worker")).toEqual({
      agentId: "worker",
      state: "waits",
      task: { id: "t1", title: "Review me" },
      why: "Review, round 1",
    });
  });

  it("an agent that divided the work waits with no activity, blocked waits, and done rests", () => {
    const lines = agentStates({
      tasks: [
        task({ id: "t1", status: "in_progress", agentProfileId: "divided" }),
        task({
          id: "t2",
          status: "blocked",
          agentProfileId: "blocked",
          waiting: { on: "person", why: "Needs a choice" },
        }),
        task({ id: "t3", status: "done", agentProfileId: "resting" }),
      ],
      members: ["divided", "blocked", "resting"],
      leadAgentId: "lead",
      leadRunning: false,
    });
    expect(lines.find((line) => line.agentId === "divided")).toMatchObject({
      state: "waits",
      task: { id: "t1" },
    });
    expect(lines.find((line) => line.agentId === "blocked")).toMatchObject({
      state: "waits",
      why: "Needs a choice",
    });
    expect(lines.find((line) => line.agentId === "resting")).toEqual({
      agentId: "resting",
      state: "rests",
    });
  });

  it("an agent with two tasks works when one task works, whatever waits", () => {
    const lines = agentStates({
      tasks: [
        task({
          id: "t1",
          title: "Review",
          status: "in_review",
          agentProfileId: "a1",
          waiting: { on: "reviewer", who: "a1", why: "Review, round 1" },
          updatedAt: 9000,
        }),
        task({
          id: "t2",
          title: "Build",
          status: "in_progress",
          agentProfileId: "a1",
          lastActivityAt: 4000,
          updatedAt: 2000,
        }),
      ],
      members: ["a1"],
      leadAgentId: "lead",
      leadRunning: false,
    });
    expect(lines.find((line) => line.agentId === "a1")).toEqual({
      agentId: "a1",
      state: "works",
      task: { id: "t2", title: "Build" },
      lastActivityAt: 4000,
    });
  });

  it("the lead works while its turn runs, waits while its main task is open, and else rests", () => {
    const main = task({ id: "main", status: "in_progress", agentProfileId: "lead", sessionId: "s1" });
    const running = agentStates({
      tasks: [main],
      members: ["a1"],
      leadAgentId: "lead",
      leadRunning: true,
    });
    expect(running[0]).toEqual({
      agentId: "lead",
      state: "works",
      task: { id: "main", title: "main" },
    });
    const waiting = agentStates({
      tasks: [main],
      members: ["a1"],
      leadAgentId: "lead",
      leadRunning: false,
    });
    expect(waiting[0]).toMatchObject({ agentId: "lead", state: "waits", task: { id: "main" } });
    const resting = agentStates({
      tasks: [task({ id: "main", status: "done", agentProfileId: "lead" })],
      members: [],
      leadAgentId: "lead",
      leadRunning: false,
    });
    expect(resting).toEqual([{ agentId: "lead", state: "rests" }]);
  });

  it("the lead is first and an agent in two places of the tree has one line", () => {
    const lines = agentStates({
      tasks: [],
      members: ["a1", "lead", "a1", "a2"],
      leadAgentId: "lead",
      leadRunning: false,
    });
    expect(lines.map((line) => line.agentId)).toEqual(["lead", "a1", "a2"]);
    expect(lines.every((line) => line.state === "rests")).toBe(true);
  });
});

describe("relativeTime", () => {
  it("writes the time in the present language", () => {
    const now = Date.UTC(2026, 11, 29, 12, 0, 0);
    expect(relativeTime(now - 2 * 60_000, "en", now)).toBe("2 minutes ago");
    expect(relativeTime(now - 3 * 3_600_000, "en", now)).toBe("3 hours ago");
    expect(relativeTime(now - 24 * 3_600_000, "en", now)).toBe("yesterday");
    expect(relativeTime(now - 2 * 60_000, "pt", now)).toMatch(/2 min/);
  });
});
