import "reflect-metadata";
import {
  parentRefusal,
  taskBegan,
  taskMovable,
} from "../../../../src/backend/core/task/moveTask";
import type { TaskGraphEdge, TaskView } from "../../../../src/backend/core/task/types";
import { describe, expect, it } from "vitest";

function task(overrides: Partial<TaskView> & { id: string }): TaskView {
  return {
    title: overrides.id,
    status: "todo",
    priority: "medium",
    source: "manual",
    order: 0,
    createdAt: 0,
    updatedAt: 0,
    kind: "general",
    revision: 1,
    acceptance: [],
    ...overrides,
  } as TaskView;
}

describe("moveTask refusals", () => {
  it("each refusal has its reason", () => {
    const base = task({ id: "t", parentId: "now", projectId: "p1", workspaceId: "w1" });
    const present = task({ id: "now", projectId: "p1", workspaceId: "w1" });
    const target = task({ id: "target", projectId: "p1", workspaceId: "w1" });
    const tasks = [base, present, target];
    const check = (
      overrides: Partial<TaskView> = {},
      parent: TaskView | null = target,
      extras: Partial<Parameters<typeof parentRefusal>[0]> = {}
    ) =>
      parentRefusal({
        task: { ...base, ...overrides },
        parent,
        tasks: extras.tasks ?? tasks,
        edges: extras.edges ?? [],
        under: extras.under,
      });

    expect(check({ status: "in_progress" })).toBe(
      "It already began: its branch comes from the task above it now"
    );
    expect(check({ runId: "r1" })).toBe(
      "It already began: its branch comes from the task above it now"
    );
    expect(check({ holder: "h1" })).toBe(
      "It already began: its branch comes from the task above it now"
    );
    expect(check({ worktree: "/tmp/wt" })).toBe(
      "It already began: its branch comes from the task above it now"
    );
    const child = task({ id: "child", parentId: "t", status: "in_review" });
    expect(check({}, target, { tasks: [base, present, target, child] })).toBe(
      "It already began: its branch comes from the task above it now"
    );
    const below = task({ id: "below", parentId: "t", status: "todo" });
    expect(check({}, below, { tasks: [base, present, target, below] })).toBe(
      "A task cannot be under itself"
    );

    expect(check({ parentId: undefined, sessionId: "s1" }, present)).toBe(
      "This is the main task of a conversation"
    );
    expect(check({}, present)).toBe("It is already there");
    expect(check({}, { ...base })).toBe("A task cannot be under itself");

    const doneParent = task({ id: "done", status: "done", projectId: "p1", workspaceId: "w1" });
    expect(check({}, doneParent, { tasks: [base, present, target, doneParent] })).toBe(
      '"done" does not take more work'
    );
    const cancelledParent = task({
      id: "cancelled",
      status: "cancelled",
      projectId: "p1",
      workspaceId: "w1",
    });
    expect(
      check({}, cancelledParent, { tasks: [base, present, target, cancelledParent] })
    ).toBe('"cancelled" does not take more work');
    const reviewChild = task({
      id: "review",
      parentId: "target",
      status: "in_review",
      projectId: "p1",
      workspaceId: "w1",
    });
    expect(check({}, reviewChild, { tasks: [base, present, target, reviewChild] })).toBe(
      '"review" does not take more work'
    );
    const reviewMain = task({
      id: "review-main",
      status: "in_review",
      projectId: "p1",
      workspaceId: "w1",
    });
    expect(
      check({}, reviewMain, { tasks: [base, present, target, reviewMain] })
    ).toBeUndefined();

    const otherProject = task({ id: "other", projectId: "p2", workspaceId: "w1" });
    expect(check({}, otherProject, { tasks: [base, present, target, otherProject] })).toBe(
      '"other" is of another project'
    );
    const otherWorkspace = task({ id: "other-w", projectId: "p1", workspaceId: "w2" });
    expect(
      check({}, otherWorkspace, { tasks: [base, present, target, otherWorkspace] })
    ).toBe('"other-w" is of another project');

    const teamTask = task({
      id: "t",
      parentId: "now",
      teamId: "team-1",
      agentProfileId: "a1",
      projectId: "p1",
      workspaceId: "w1",
    });
    const main = task({
      id: "root",
      sessionId: "lead",
      agentProfileId: "lead",
      projectId: "p1",
      workspaceId: "w1",
    });
    const parentUnderMain = task({
      id: "target",
      parentId: "root",
      sessionId: "run-1",
      agentProfileId: "a2",
      projectId: "p1",
      workspaceId: "w1",
    });
    const presentUnderMain = task({
      id: "now",
      parentId: "root",
      projectId: "p1",
      workspaceId: "w1",
    });
    const otherRoot = task({
      id: "root-2",
      sessionId: "lead-2",
      projectId: "p1",
      workspaceId: "w1",
    });
    const foreignParent = task({
      id: "foreign",
      parentId: "root-2",
      sessionId: "run-2",
      agentProfileId: "a2",
      projectId: "p1",
      workspaceId: "w1",
    });
    const teamTasks = [teamTask, main, parentUnderMain, presentUnderMain, otherRoot, foreignParent];
    const teamCheck = (
      parent: TaskView | null,
      under: readonly string[] = ["a1", "a2"]
    ) => check({ teamId: "team-1", agentProfileId: "a1" }, parent, { tasks: teamTasks, under });

    expect(teamCheck(null)).toBe("It belongs to another request");
    expect(teamCheck(foreignParent)).toBe("It belongs to another request");
    const silentParent = task({
      id: "silent",
      parentId: "root",
      agentProfileId: "a2",
      projectId: "p1",
      workspaceId: "w1",
    });
    expect(teamCheck(silentParent, ["a1", "a2"])).toBe(
      '"silent" did not begin: nobody there can receive the result'
    );
    expect(teamCheck(parentUnderMain, ["a2"])).toBe(
      "a1 does not work under a2"
    );
    expect(
      check(
        { teamId: "team-1", agentProfileId: undefined },
        parentUnderMain,
        { tasks: teamTasks, under: ["a1", "a2"] }
      )
    ).toBe("Its agent does not work under a2");
    expect(
      parentRefusal({
        task: { ...teamTask },
        parent: parentUnderMain,
        tasks: teamTasks,
        edges: [],
        under: ["a1", "a2"],
      })
    ).toBeUndefined();

    expect(check({}, null)).toBeUndefined();
  });

  it("a need and the new place that wait for each other are refused", () => {
    const base = task({ id: "t", parentId: "now", projectId: "p1", workspaceId: "w1" });
    const present = task({ id: "now", projectId: "p1", workspaceId: "w1" });
    const target = task({ id: "target", projectId: "p1", workspaceId: "w1" });
    const tasks = [base, present, target];
    const need: TaskGraphEdge = { id: "t->target", from: "t", to: "target", kind: "depends" };
    expect(
      parentRefusal({ task: base, parent: target, tasks, edges: [need] })
    ).toBe("They would wait for each other");
    const unrelated: TaskGraphEdge = {
      id: "t->now",
      from: "t",
      to: "now",
      kind: "depends",
    };
    expect(
      parentRefusal({ task: base, parent: target, tasks, edges: [unrelated] })
    ).toBeUndefined();
  });

  it("tells which tasks may be dragged", () => {
    const main = task({ id: "main", sessionId: "lead" });
    const card = task({ id: "card" });
    const child = task({ id: "child", parentId: "card" });
    const started = task({ id: "started", parentId: "card", runId: "r1", status: "todo" });
    const tasks = [main, card, child, started];
    expect(taskBegan(started)).toBe(true);
    expect(taskBegan(card)).toBe(false);
    expect(taskMovable(card, tasks)).toBe(false);
    expect(taskMovable(main, tasks)).toBe(false);
    expect(taskMovable(child, tasks)).toBe(true);
    expect(taskMovable(started, tasks)).toBe(false);
  });
});
