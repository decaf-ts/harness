import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { Task } from "../../../../src/backend/core/task/models";
import {
  TaskError,
  TaskTransitionError,
} from "../../../../src/backend/core/task/errors";
import type { BoardSourceProvider } from "../../../../src/backend/core/board/types";
import type { TaskEvent } from "../../../../src/backend/core/task/TaskService";
import type { ExternalTaskInput } from "../../../../src/backend/core/task/types";
import { bootTaskUnit, type TaskUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function fakeProvider(
  id: "jira" | "github",
  items: ExternalTaskInput[]
): BoardSourceProvider {
  return {
    id,
    title: id === "jira" ? "Jira" : "GitHub",
    provider: id,
    source: id,
    async intake(): Promise<ExternalTaskInput[]> {
      return items.map((item) => ({ ...item }));
    },
  };
}

describe("TaskService store over a RAM adapter (integration)", () => {
  let unit: TaskUnit;

  beforeEach(async () => {
    unit = await bootTaskUnit("harness-task-store");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("two changes of different fields at once are both kept", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Initial", description: "one" });

    for (let index = 0; index < 20; index += 1) {
      await Promise.all([
        tasks.update(created.id, { title: `Title ${index}` }),
        tasks.update(created.id, { description: `Description ${index}` }),
      ]);
      const view = await tasks.get(created.id);
      expect(view.title).toBe(`Title ${index}`);
      expect(view.description).toBe(`Description ${index}`);
    }
    expect((await tasks.get(created.id)).revision).toBe(40);
  });

  it("a change with an old revision is refused with 409 and changes nothing", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Revisioned" });
    expect(created.revision).toBe(0);

    const first = await tasks.update(created.id, { title: "First change" });
    expect(first.revision).toBe(1);

    const error = await rejection(
      tasks.update(created.id, { title: "Stale change", expectedRevision: 0 })
    );
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);
    expect((error as TaskTransitionError).message).toContain("is now 1");

    const unchanged = await tasks.get(created.id);
    expect(unchanged.title).toBe("First change");
    expect(unchanged.revision).toBe(1);

    const second = await tasks.update(created.id, {
      title: "Second change",
      expectedRevision: 1,
    });
    expect(second.revision).toBe(2);
  });

  it("one of two claims takes the task, the other gets 409", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Claimed" });

    const results = await Promise.allSettled([
      tasks.claim(created.id, { holder: "agent-a", from: ["todo"] }),
      tasks.claim(created.id, { holder: "agent-b", from: ["todo"] }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const error = (rejected[0] as PromiseRejectedResult).reason;
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);

    const view = await tasks.get(created.id);
    expect(view.status).toBe("todo");
    expect(["agent-a", "agent-b"]).toContain(view.holder);
    const winner =
      (fulfilled[0] as PromiseFulfilledResult<{ holder?: string }>).value
        .holder;
    expect(view.holder).toBe(winner);
  });

  it("a release by who does not hold it changes nothing", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Held" });
    await tasks.claim(created.id, { holder: "agent-a", from: ["todo"] });
    const before = await tasks.get(created.id);

    expect(await tasks.release(created.id, "agent-b")).toBe(false);
    const afterWrong = await tasks.get(created.id);
    expect(afterWrong.holder).toBe("agent-a");
    expect(afterWrong.revision).toBe(before.revision);

    expect(await tasks.release(created.id, "agent-a")).toBe(true);
    const released = await tasks.get(created.id);
    expect(released.holder).toBeUndefined();
    expect(released.revision).toBe(before.revision + 1);
  });

  it("blocked with nobody to unblock is refused with 400", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Blocked without a reason" });

    const missing = await rejection(
      tasks.settle(created.id, { status: "blocked" })
    );
    expect(missing).toBeInstanceOf(TaskError);
    expect((missing as TaskError).code).toBe(400);
    expect((missing as TaskError).message).toContain(
      "A blocked task names who unblocks it"
    );

    const withoutWho = await rejection(
      tasks.settle(created.id, {
        status: "blocked",
        waiting: { on: "person", why: "waiting" },
      })
    );
    expect(withoutWho).toBeInstanceOf(TaskError);
    expect((withoutWho as TaskError).code).toBe(400);

    const moved = await tasks.transition(created.id, "blocked");
    expect(moved.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Moved by a person",
    });
  });

  it("leaving blocked clears what it waited for", async () => {
    const { tasks } = unit;
    const blocked = await tasks.create({ title: "Blocked" });
    await tasks.transition(blocked.id, "blocked");
    const resumed = await tasks.transition(blocked.id, "in_progress");
    expect(resumed.waiting).toBeUndefined();

    const reviewing = await tasks.create({ title: "In review" });
    await tasks.transition(reviewing.id, "in_progress");
    await tasks.transition(reviewing.id, "in_review");
    const waiting = await tasks.settle(reviewing.id, {
      waiting: { on: "person", who: "person", why: "Needs an answer" },
    });
    expect(waiting.waiting?.why).toBe("Needs an answer");
    const rework = await tasks.transition(reviewing.id, "in_progress");
    expect(rework.waiting).toBeUndefined();

    const kept = await tasks.create({ title: "Kept waiting" });
    await tasks.transition(kept.id, "blocked");
    const continued = await tasks.settle(kept.id, {
      status: "in_progress",
      waiting: { on: "agent", who: "agent-a", why: "Still waiting" },
    });
    expect(continued.waiting).toEqual({
      on: "agent",
      who: "agent-a",
      why: "Still waiting",
    });
  });

  it("an older row reads as work, revision 0, and is not written by the reading", async () => {
    const { tasks } = unit;
    const repo = ModelService.forModel<Task, ModelService<Task>>(Task);
    const now = Date.now();
    const id = "legacy-task";
    await repo.create(
      new Task({
        id,
        title: "Older row",
        status: "todo",
        priority: "medium",
        source: "local",
        order: 0,
        createdAt: now,
        updatedAt: now,
      })
    );
    const before = JSON.stringify(await repo.read(id));

    const view = await tasks.get(id);
    expect(view.kind).toBe("work");
    expect(view.revision).toBe(0);
    expect(view.acceptance).toEqual([]);

    const after = JSON.stringify(await repo.read(id));
    expect(after).toBe(before);
  });

  it("the thread keeps the order and one row for an id", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Threaded" });

    await tasks.say({
      id: "a",
      taskId: created.id,
      kind: "message",
      author: "person",
      text: "first",
    });
    await tasks.say({
      id: "b",
      taskId: created.id,
      kind: "report",
      author: "agent-a",
      text: "second",
    });
    await tasks.say({
      id: "c",
      taskId: created.id,
      kind: "question",
      author: "agent-a",
      text: "third",
      question: { to: "person", options: [{ label: "yes" }, { label: "no" }] },
    });

    const again = await tasks.say({
      id: "b",
      taskId: created.id,
      kind: "message",
      author: "person",
      text: "changed",
    });
    expect(again.text).toBe("second");

    const thread = await tasks.wholeThread(created.id);
    expect(thread.map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(thread.map((row) => row.text)).toEqual(["first", "second", "third"]);
    expect(thread[2].question).toEqual({
      to: "person",
      options: [{ label: "yes" }, { label: "no" }],
    });
  });

  it("the reports of several tasks are counted in one reading", async () => {
    const { tasks } = unit;
    const first = await tasks.create({ title: "First" });
    const second = await tasks.create({ title: "Second" });
    const none = await tasks.create({ title: "None" });
    await tasks.say({ taskId: first.id, kind: "report", author: "agent-a", text: "r1" });
    await tasks.say({ taskId: first.id, kind: "report", author: "agent-a", text: "r2" });
    await tasks.say({ taskId: first.id, kind: "status", author: "agent-a", text: "s" });
    await tasks.say({ taskId: second.id, kind: "report", author: "agent-b", text: "r1" });

    const counts = await tasks.countReports([first.id, second.id, none.id]);
    expect(counts.get(first.id)).toBe(2);
    expect(counts.get(second.id)).toBe(1);
    expect(counts.get(none.id)).toBe(0);
  });

  it("the program may end a consult from in_progress, and no other kind", async () => {
    const { tasks } = unit;
    const consult = await tasks.create({ title: "Consult", kind: "consult" });
    await tasks.transition(consult.id, "in_progress");
    const ended = await tasks.settle(consult.id, { status: "done" });
    expect(ended.status).toBe("done");

    const early = await tasks.create({ title: "Early consult", kind: "consult" });
    const earlyError = await rejection(
      tasks.settle(early.id, { status: "done" })
    );
    expect(earlyError).toBeInstanceOf(TaskTransitionError);

    const work = await tasks.create({ title: "Work", kind: "work" });
    await tasks.transition(work.id, "in_progress");
    const refusal = await rejection(tasks.settle(work.id, { status: "done" }));
    expect(refusal).toBeInstanceOf(TaskTransitionError);
    expect((refusal as TaskTransitionError).code).toBe(409);
  });

  it("two answers at the same time: one is kept, the other gets 409", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Questioned" });
    const question = await tasks.say({
      id: "q-1",
      taskId: created.id,
      kind: "question",
      author: "agent-a",
      text: "Which?",
      question: { to: "person", options: [{ label: "a" }, { label: "b" }] },
    });

    const results = await Promise.allSettled([
      tasks.closeQuestion(question.id, { answer: "a", answeredBy: "person" }),
      tasks.closeQuestion(question.id, { answer: "b", answeredBy: "person" }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const error = (rejected[0] as PromiseRejectedResult).reason;
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);

    const row = (await tasks.wholeThread(created.id))[0];
    const winner = (
      fulfilled[0] as PromiseFulfilledResult<{
        question?: { answer?: string; answeredBy?: string };
      }>
    ).value;
    expect(row.question?.answer).toBe(winner.question?.answer);
    expect(["a", "b"]).toContain(row.question?.answer);
    expect(row.question?.answeredBy).toBe("person");
  });

  it("the same message id said twice at the same time gives one row", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Same id" });

    const [first, second] = await Promise.all([
      tasks.say({
        id: "same-1",
        taskId: created.id,
        kind: "message",
        author: "person",
        text: "hello",
      }),
      tasks.say({
        id: "same-1",
        taskId: created.id,
        kind: "message",
        author: "person",
        text: "hello again",
      }),
    ]);

    expect(first.id).toBe("same-1");
    expect(second.id).toBe("same-1");
    const thread = await tasks.wholeThread(created.id);
    expect(thread).toHaveLength(1);
    expect(thread[0].id).toBe("same-1");
  });

  it("a task created as blocked names the person", async () => {
    const { tasks } = unit;
    const created = await tasks.create({
      title: "Created blocked",
      status: "blocked",
    });
    expect(created.status).toBe("blocked");
    expect(created.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Moved by a person",
    });
  });

  it("an import never changes kind, holder, status or waiting, and an item without title leaves the title of the task", async () => {
    const { tasks, sources, board } = unit;
    const created = await tasks.create({
      title: "Original title",
      source: "jira",
      externalId: "J-99",
      kind: "code",
    });
    await tasks.claim(created.id, { holder: "agent-a", from: ["todo"] });
    await tasks.transition(created.id, "in_progress");
    await tasks.transition(created.id, "in_review");
    await tasks.settle(created.id, {
      waiting: { on: "person", who: "person", why: "Waiting for review" },
    });
    await tasks.say({
      id: "m-1",
      taskId: created.id,
      kind: "message",
      author: "person",
      text: "kept",
    });

    const items: ExternalTaskInput[] = [
      {
        externalId: "J-99",
        title: undefined as unknown as string,
        description: "Updated description",
        status: "done",
        priority: "low",
      },
    ];
    const dispose = sources.register(fakeProvider("jira", items));
    try {
      await board.intake("jira");
    } finally {
      dispose();
    }

    const view = await tasks.get(created.id);
    expect(view.kind).toBe("code");
    expect(view.holder).toBe("agent-a");
    expect(view.status).toBe("in_review");
    expect(view.waiting).toEqual({
      on: "person",
      who: "person",
      why: "Waiting for review",
    });
    expect(view.title).toBe("Original title");
    expect(view.description).toBe("Updated description");
    expect((await tasks.wholeThread(created.id)).map((row) => row.id)).toEqual([
      "m-1",
    ]);
  });

  it("decompose and update do not wait for themselves", async () => {
    const { tasks } = unit;
    const parent = await tasks.create({ title: "Parent" });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const finished = await Promise.race([
      Promise.all([
        tasks.decompose(parent.id, { items: [{ title: "Child" }] }),
        tasks.update(parent.id, { description: "Updated" }),
      ]),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("decompose or update waited for itself")),
          2000
        );
      }),
    ]);
    if (timer) clearTimeout(timer);

    expect(finished).toHaveLength(2);
    expect(Date.now() - started).toBeLessThan(2000);
    expect((await tasks.get(parent.id)).description).toBe("Updated");
    expect((await tasks.list({ parentId: parent.id })).length).toBe(1);
  });

  it("tells created, moved and changed once each, after the write, with who it waited for before", async () => {
    const { tasks } = unit;
    const events: TaskEvent[] = [];
    const stop = tasks.onTask((event) => {
      events.push(event);
    });
    try {
      const created = await tasks.create({ title: "Announced" });
      expect(events.map((event) => event.type)).toEqual(["created"]);
      expect(events[0].task.id).toBe(created.id);
      expect(events[0].from).toBeUndefined();

      await tasks.update(created.id, { status: "blocked" });
      expect(events.map((event) => event.type)).toEqual([
        "created",
        "moved",
      ]);
      expect(events[1].task.status).toBe("blocked");
      expect(events[1].task.waiting?.who).toBe("person");
      expect(events[1].from).toEqual({ status: "todo" });

      const changed = await tasks.update(created.id, { title: "Renamed" });
      expect(events.map((event) => event.type)).toEqual([
        "created",
        "moved",
        "changed",
      ]);
      expect(events[2].task.title).toBe("Renamed");
      expect(events[2].task.revision).toBe(changed.revision);
      expect(events[2].from).toEqual({
        status: "blocked",
        waitingWho: "person",
      });
    } finally {
      stop();
    }
  });

  it("a report of 300,000 characters keeps its end", async () => {
    const { tasks } = unit;
    const task = await tasks.create({ title: "Long report" });
    const text = `HEAD${"x".repeat(300_000)}TAIL`;
    const report = await tasks.say({
      taskId: task.id,
      kind: "report",
      author: "agent-a",
      text,
    });
    expect(report.text.length).toBeLessThanOrEqual(200_000);
    expect(report.text.startsWith("HEAD")).toBe(true);
    expect(report.text.endsWith("TAIL")).toBe(true);
    expect(report.text).toContain("left out");
    const verdict = await tasks.say({
      taskId: task.id,
      kind: "verdict",
      author: "agent-a",
      text: `VERDICT${"y".repeat(300_000)}APPROVE`,
      facts: { verdict: "approve", round: 1 },
    });
    expect(verdict.text.length).toBeLessThanOrEqual(200_000);
    expect(verdict.text.startsWith("VERDICT")).toBe(true);
    expect(verdict.text.endsWith("APPROVE")).toBe(true);
  });
});
