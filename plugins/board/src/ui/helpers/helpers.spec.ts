/**
 * @module harness-board/ui/helpers/spec
 * @summary The tables of `taskActions` and `taskReason`.
 */
import { describe, expect, it } from "vitest";
import { taskView } from "@harness/testing/harness-fixtures";
import type { TaskView } from "@decaf-ts/harness-core/ui/common";
import { taskActions } from "./actions";
import { taskReason } from "./reason";

function card(status: TaskView["status"], extra: Partial<TaskView> = {}): TaskView {
  return taskView({ id: "t1", title: "Task", status, ...extra });
}

describe("the actions of a card", () => {
  it("approves a task in review that waits for the person, and offers changes, review and cancel", () => {
    const task = card("in_review", {
      kind: "code",
      teamId: "team-1",
      waiting: { on: "person", who: "person", why: "Ready for approval" },
    });
    const actions = taskActions(task, []);
    expect(actions.main).toMatchObject({
      name: "approve",
      kind: "approve",
      labelKey: "harness.board.action.approve",
    });
    expect(actions.menu.map((action) => action.name)).toEqual([
      "changes",
      "review",
      "cancel",
    ]);
    const cancel = actions.menu.at(-1)!;
    expect(cancel).toMatchObject({
      danger: true,
      separatorBefore: true,
    });
  });

  it("does not approve a card held, waiting for an answer, or waiting for someone else", () => {
    const held = card("in_review", {
      holder: "agentic-1",
      waiting: { on: "person", who: "person", why: "Ready" },
    });
    expect(taskActions(held, []).main).toBeUndefined();
    expect(taskActions(held, []).menu.map((action) => action.name)).toEqual(["cancel"]);
    const asked = card("in_review", {
      waiting: {
        on: "person",
        who: "person",
        why: "Ready",
        messageId: "question-1",
      },
    });
    expect(taskActions(asked, []).main).toBeUndefined();
    const other = card("in_review", {
      waiting: { on: "reviewer", who: "agent-1", why: "Review, round 1" },
    });
    expect(taskActions(other, []).main).toBeUndefined();
  });

  it("approves a task that waits for the person outside and asks for changes on one that waits for its pull request", () => {
    const external = card("in_review", {
      waiting: { on: "external", who: "person", why: "Merged, and the folder has work" },
    });
    expect(taskActions(external, []).main?.name).toBe("approve");
    const pullRequest = card("in_review", {
      waiting: { on: "external", who: "pull-request", why: "Pull request #1 is open" },
    });
    const prActions = taskActions(pullRequest, []);
    expect(prActions.main).toBeUndefined();
    expect(prActions.menu.map((action) => action.name)).toEqual(["changes", "cancel"]);
    const program = card("in_review", {
      waiting: { on: "external", who: "program", why: "Sending the work" },
    });
    expect(taskActions(program, []).main).toBeUndefined();
    expect(taskActions(program, []).menu.map((action) => action.name)).toEqual(["cancel"]);
  });

  it("tries a blocked card again, and one waiting for the folder of the person", () => {
    expect(taskActions(card("blocked"), []).main).toMatchObject({
      name: "retry",
      kind: "retry",
      labelKey: "harness.board.action.retry",
    });
    const folder = card("todo", {
      waiting: { on: "folder", who: "person", why: "The folder is gone" },
    });
    expect(taskActions(folder, []).main).toMatchObject({ name: "retry" });
    const budget = card("todo", {
      waiting: { on: "budget", who: "person", why: 'task "Login" reached 1 of 1 USD' },
    });
    expect(taskActions(budget, []).main).toMatchObject({
      name: "retry",
      kind: "retry",
      labelKey: "harness.board.action.retry",
    });
  });

  it("keeps the legacy actions of a card with no team: the first is main, the rest in the menu", () => {
    const backlog = taskActions(card("backlog"), ["todo"]);
    expect(backlog.main).toMatchObject({
      name: "todo",
      kind: "move",
      status: "todo",
      labelKey: "harness.board.action.start",
    });
    const todo = taskActions(card("todo"), ["in_progress"]);
    expect(todo.main).toMatchObject({
      name: "in_progress",
      status: "in_progress",
      labelKey: "harness.board.action.run",
    });
    const running = taskActions(card("in_progress"), ["in_review"]);
    expect(running.main).toMatchObject({
      name: "in_review",
      status: "in_review",
      labelKey: "harness.board.action.toReview",
    });
    const extras = taskActions(card("todo"), ["in_progress", "todo"]);
    expect(extras.main?.name).toBe("in_progress");
    expect(extras.menu.map((action) => action.name)).toEqual(["todo", "cancel"]);
  });

  it("offers Stop on a running agent, and not on a review or a program holder", () => {
    const running = taskActions(card("in_progress", { holder: "flow-1" }), []);
    expect(running.menu.map((action) => action.name)).toEqual(["stop", "cancel"]);
    const review = taskActions(
      card("in_progress", {
        holder: "agentic-1",
        waiting: { on: "reviewer", who: "r", why: "Review" },
      }),
      []
    );
    expect(review.menu.map((action) => action.name)).toEqual(["cancel"]);
    const checks = taskActions(card("in_progress", { holder: "checks-1" }), []);
    expect(checks.menu.map((action) => action.name)).toEqual(["cancel"]);
  });

  it("offers Review again only on a code task in review, with no holder, of a team", () => {
    const waiting = { on: "person" as const, who: "person", why: "Ready" };
    const code = taskActions(
      card("in_review", { kind: "code", teamId: "t1", waiting }),
      []
    );
    expect(code.menu.some((action) => action.name === "review")).toBe(true);
    const noTeam = taskActions(card("in_review", { kind: "code", waiting }), []);
    expect(noTeam.menu.some((action) => action.name === "review")).toBe(false);
    const work = taskActions(
      card("in_review", { kind: "work", teamId: "t1", waiting }),
      []
    );
    expect(work.menu.some((action) => action.name === "review")).toBe(false);
  });

  it("has no cancel for a done or cancelled card", () => {
    expect(taskActions(card("done"), []).menu).toEqual([]);
    expect(taskActions(card("cancelled"), []).menu).toEqual([]);
  });
});

describe("the reason of a card", () => {
  it("says how many messages wait when stopped by the person", () => {
    expect(taskReason(card("blocked", { stoppedBy: "person", held: 2 }))).toEqual({
      key: "harness.board.reason.held",
      params: { n: 2 },
    });
    expect(taskReason(card("blocked", { stoppedBy: "person" }))).toEqual({
      key: "harness.board.reason.stoppedPerson",
      params: {},
    });
    expect(taskReason(card("blocked", { stoppedBy: "agent" }))).toEqual({
      key: "harness.board.reason.stoppedAgent",
      params: {},
    });
  });

  it("says why a card waits", () => {
    const waiting = { on: "person" as const, who: "person", why: "Ready for approval" };
    expect(
      taskReason(card("in_review", { waiting, stoppedBy: undefined }))
    ).toEqual({
      key: "harness.board.reason.why",
      params: { why: "Ready for approval" },
    });
  });

  it("says the round of the approval of a done task, else that it is done with a summary", () => {
    expect(taskReason(card("done", { rounds: 2, hasSummary: true }))).toEqual({
      key: "harness.board.reason.approvedRound",
      params: { n: 3 },
    });
    expect(taskReason(card("done", { hasSummary: true }))).toEqual({
      key: "harness.board.reason.done",
      params: {},
    });
    expect(taskReason(card("done"))).toBeNull();
    expect(taskReason(card("todo"))).toBeNull();
  });
});
