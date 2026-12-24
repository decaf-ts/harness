import "reflect-metadata";
import { TaskNotFoundError, TaskCycleError, TaskTransitionError } from "../../../../src/backend/core/task/errors";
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

describe("TaskService over a RAM adapter (integration)", () => {
  let unit: TaskUnit;

  beforeEach(async () => {
    unit = await bootTaskUnit("harness-task-service");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("walks the gate journey todo -> in_progress -> in_review -> done", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Ship M2" });
    expect(created.status).toBe("todo");

    const running = await tasks.transition(created.id, "in_progress");
    expect(running.status).toBe("in_progress");

    const review = await tasks.transition(created.id, "in_review");
    expect(review.status).toBe("in_review");

    const done = await tasks.transition(created.id, "done");
    expect(done.status).toBe("done");
  });

  it("rejects an illegal transition with TaskTransitionError", async () => {
    const { tasks } = unit;
    const created = await tasks.create({ title: "Illegal hop" });

    const error = await rejection(tasks.transition(created.id, "done"));
    expect(error).toBeInstanceOf(TaskTransitionError);
    expect((error as TaskTransitionError).code).toBe(409);

    const updateError = await rejection(
      tasks.update(created.id, { status: "done" })
    );
    expect(updateError).toBeInstanceOf(TaskTransitionError);
  });

  it("refuses done while a child is still open, then allows it once children close", async () => {
    const { tasks } = unit;
    const parent = await tasks.create({ title: "Parent epic" });
    const children = await tasks.decompose(parent.id, {
      items: [{ title: "Child one" }, { title: "Child two" }],
    });
    expect(children).toHaveLength(2);

    await tasks.transition(parent.id, "in_progress");
    await tasks.transition(parent.id, "in_review");

    const blocked = await rejection(tasks.transition(parent.id, "done"));
    expect(blocked).toBeInstanceOf(TaskTransitionError);
    expect((blocked as TaskTransitionError).message).toMatch(/open child/i);

    for (const child of children) {
      await tasks.transition(child.id, "in_progress");
      await tasks.transition(child.id, "in_review");
      await tasks.transition(child.id, "done");
    }

    const done = await tasks.transition(parent.id, "done");
    expect(done.status).toBe("done");
  });

  it("decompose creates children linked by parentId and inherits project/source", async () => {
    const { tasks } = unit;
    const parent = await tasks.create({
      title: "Parent",
      projectId: "proj-m2",
    });

    const [first, second] = await tasks.decompose(parent.id, {
      items: [
        { title: "First", priority: "high", assignee: "ada" },
        { title: "Second" },
      ],
    });

    expect(first.parentId).toBe(parent.id);
    expect(second.parentId).toBe(parent.id);
    expect(first.projectId).toBe("proj-m2");
    expect(first.priority).toBe("high");
    expect(first.assignee).toBe("ada");
    expect(first.source).toBe(parent.source);
    expect(first.status).toBe("todo");

    const listed = await tasks.list({ parentId: parent.id });
    expect(listed.map((task) => task.id).sort()).toEqual(
      [first.id, second.id].sort()
    );
  });

  it("decompose rejects duplicate child titles", async () => {
    const { tasks } = unit;
    const parent = await tasks.create({ title: "Dup parent" });
    const error = await rejection(
      tasks.decompose(parent.id, {
        items: [{ title: "Same" }, { title: "  same  " }],
      })
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/duplicate/i);
  });

  it("setDependencies rejects a proposed cycle and persists valid dependencies", async () => {
    const { tasks } = unit;
    const [a, b, c, d] = await Promise.all([
      tasks.create({ title: "A" }),
      tasks.create({ title: "B" }),
      tasks.create({ title: "C" }),
      tasks.create({ title: "D" }),
    ]);

    const persisted = await tasks.setDependencies(b.id, [a.id]);
    expect(persisted.map((task) => task.id)).toEqual([a.id]);
    expect((await tasks.dependenciesOf(b.id)).map((task) => task.id)).toEqual([
      a.id,
    ]);

    const twoCycle = await rejection(tasks.setDependencies(a.id, [b.id]));
    expect(twoCycle).toBeInstanceOf(TaskCycleError);
    expect((twoCycle as TaskCycleError).code).toBe(422);

    const selfEdge = await rejection(tasks.setDependencies(a.id, [a.id]));
    expect(selfEdge).toBeInstanceOf(TaskCycleError);

    await tasks.setDependencies(c.id, [b.id]);
    const threeCycle = await rejection(tasks.setDependencies(a.id, [c.id]));
    expect(threeCycle).toBeInstanceOf(TaskCycleError);

    const missing = await rejection(
      tasks.setDependencies(a.id, ["does-not-exist"])
    );
    expect(missing).toBeInstanceOf(TaskNotFoundError);

    await tasks.setDependencies(b.id, [d.id]);
    expect((await tasks.dependenciesOf(b.id)).map((task) => task.id)).toEqual([
      d.id,
    ]);
  });

  it("graph exposes decomposes and depends edges plus a deterministic topological order", async () => {
    const { tasks } = unit;
    const parent = await tasks.create({ title: "Graph parent" });
    const children = await tasks.decompose(parent.id, {
      items: [{ title: "Graph child 1" }, { title: "Graph child 2" }],
    });
    const dependency = await tasks.create({ title: "Graph dependency" });
    await tasks.setDependencies(children[0].id, [dependency.id]);

    const graph = await tasks.graph();

    const decomposes = graph.edges.filter((edge) => edge.kind === "decomposes");
    expect(decomposes.map((edge) => `${edge.from}->${edge.to}`).sort()).toEqual(
      [
        `${parent.id}->${children[0].id}`,
        `${parent.id}->${children[1].id}`,
      ].sort()
    );

    const depends = graph.edges.filter((edge) => edge.kind === "depends");
    expect(depends).toHaveLength(1);
    expect(depends[0]).toMatchObject({
      from: children[0].id,
      to: dependency.id,
      kind: "depends",
    });

    const at = (id: string) => graph.order.indexOf(id);
    expect(new Set(graph.order).size).toBe(graph.nodes.length);
    expect(at(parent.id)).toBeLessThan(at(children[0].id));
    expect(at(parent.id)).toBeLessThan(at(children[1].id));

    for (const edge of graph.edges) {
      expect(at(edge.from)).toBeLessThan(at(edge.to));
    }

    const again = await tasks.graph();
    expect(again.order).toEqual(graph.order);
  });

  it("validateEdges reports a three-node cycle", async () => {
    const { tasks } = unit;
    const report = await tasks.validateEdges([
      { from: "a", to: "b" },
      { from: "b", to: "c" },
      { from: "c", to: "a" },
    ]);
    expect(report.hasCycle).toBe(true);
    expect(report.cycle).toEqual(["a", "b", "c"]);
  });
});
