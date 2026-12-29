import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { HarnessError } from "../../../../src/shared/errors";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import {
  TaskNotFoundError,
  TaskCycleError,
  TaskRouteReferenceError,
  TaskTransitionError,
} from "../../../../src/backend/core/task/errors";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { bootTaskUnit, type TaskUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

describe("TaskService workspaces, listeners and needs over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-task-workspaces");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("a task of a workspace takes its only project", async () => {
    const { tasks, projects, newWorkspace } = unit;
    const workspaceId = await newWorkspace("Only project");
    const emptyWorkspaceId = await newWorkspace("No project");
    const project = await projects.create({
      name: "Only project",
      key: "ONLY",
      workspaceId,
    });

    const created = await tasks.create({ title: "Own task", workspaceId });
    expect(created.workspaceId).toBe(workspaceId);
    expect(created.projectId).toBe(project.id);

    const orphan = await tasks.create({
      title: "No project task",
      workspaceId: emptyWorkspaceId,
    });
    expect(orphan.workspaceId).toBe(emptyWorkspaceId);
    expect(orphan.projectId).toBeUndefined();
  });

  it("a workspace of another project is refused with 422", async () => {
    const { tasks, projects, newWorkspace } = unit;
    const firstWorkspace = await newWorkspace("First");
    const secondWorkspace = await newWorkspace("Second");
    const project = await projects.create({
      name: "First project",
      key: "FIRST",
      workspaceId: firstWorkspace,
    });

    const error = await rejection(
      tasks.create({
        title: "Wrong workspace",
        projectId: project.id,
        workspaceId: secondWorkspace,
      })
    );
    expect(error).toBeInstanceOf(TaskRouteReferenceError);
    expect((error as TaskRouteReferenceError).code).toBe(422);

    const accepted = await tasks.create({
      title: "Right workspace",
      projectId: project.id,
      workspaceId: firstWorkspace,
    });
    expect(accepted.workspaceId).toBe(firstWorkspace);
  });

  it("a change to a project of another workspace is refused with 422", async () => {
    const { tasks, projects, newWorkspace } = unit;
    const firstWorkspace = await newWorkspace("Update first");
    const secondWorkspace = await newWorkspace("Update second");
    const firstProject = await projects.create({
      name: "Update first project",
      key: "UP1",
      workspaceId: firstWorkspace,
    });
    const otherProject = await projects.create({
      name: "Update other project",
      key: "UP2",
      workspaceId: secondWorkspace,
    });
    const task = await tasks.create({ title: "Moved task", workspaceId: firstWorkspace });
    expect(task.projectId).toBe(firstProject.id);

    const error = await rejection(
      tasks.update(task.id, { projectId: otherProject.id })
    );
    expect(error).toBeInstanceOf(TaskRouteReferenceError);
    expect((error as TaskRouteReferenceError).code).toBe(422);

    const stored = await tasks.get(task.id);
    expect(stored.projectId).toBe(firstProject.id);
    expect(stored.workspaceId).toBe(firstWorkspace);
    expect(stored.revision).toBe(task.revision);
  });

  it("the filter of the workspace leaves the others out", async () => {
    const { tasks, board, newWorkspace } = unit;
    const firstWorkspace = await newWorkspace("Filter first");
    const secondWorkspace = await newWorkspace("Filter second");
    const first = await tasks.create({ title: "First task", workspaceId: firstWorkspace });
    const second = await tasks.create({ title: "Second task", workspaceId: secondWorkspace });

    const listed = await tasks.list({ workspaceId: firstWorkspace });
    expect(listed.map((task) => task.id)).toEqual([first.id]);

    const graph = await tasks.graph({ workspaceId: firstWorkspace });
    expect(graph.nodes.map((node) => node.id)).toEqual([first.id]);

    const columns = await tasks.columns({ workspaceId: firstWorkspace });
    expect(columns.flatMap((column) => column.tasks).map((task) => task.id)).toEqual([first.id]);

    const view = await board.view({ workspaceId: firstWorkspace });
    expect(view.columns.flatMap((column) => column.tasks).map((task) => task.id)).toEqual([first.id]);
    expect(second.id).not.toBe(first.id);
  });

  it("an error of the project store that is not 404 is not hidden", async () => {
    const { tasks, projects, newWorkspace } = unit;
    const workspaceId = await newWorkspace("Failing project store");
    const failure = new HarnessError(
      "project store down",
      "ProjectStoreError",
      500
    );
    const spy = vi.spyOn(projects, "get").mockRejectedValue(failure);
    try {
      const error = await rejection(
        tasks.create({
          title: "Task with failing project",
          projectId: "project-1",
          workspaceId,
        })
      );
      expect(error).toBe(failure);
    } finally {
      spy.mockRestore();
    }
  });

  it("an unknown agent is refused with 422 and another error passes as it is", async () => {
    const { tasks } = unit;
    const agents = Service.get<AgentProfileService>("harness-agent-profiles");

    const missing = await rejection(
      tasks.create({ title: "Missing agent", agentProfileId: "missing" })
    );
    expect(missing).toBeInstanceOf(TaskRouteReferenceError);
    expect((missing as TaskRouteReferenceError).code).toBe(422);

    const failure = new Error("agent store down");
    const spy = vi.spyOn(agents, "getStored").mockRejectedValue(failure);
    try {
      const error = await rejection(
        tasks.create({ title: "Failing agent", agentProfileId: "any" })
      );
      expect(error).toBe(failure);
    } finally {
      spy.mockRestore();
    }
    const serverFailure = new HarnessError(
      "agent store down",
      "AgentStoreError",
      500
    );
    const second = vi.spyOn(agents, "getStored").mockRejectedValue(serverFailure);
    try {
      const error = await rejection(
        tasks.create({ title: "Failing agent twice", agentProfileId: "any" })
      );
      expect(error).toBe(serverFailure);
    } finally {
      second.mockRestore();
    }
  });

  it("a change tells the listeners once, and a listener that throws breaks nothing", async () => {
    const { tasks } = unit;
    let calls = 0;
    const stopThrowing = tasks.onChange(() => {
      throw new Error("listener fails");
    });
    const stopCounting = tasks.onChange(() => {
      calls += 1;
    });

    const created = await tasks.create({ title: "Listened" });
    expect(calls).toBe(1);

    await tasks.update(created.id, { title: "Listened again" });
    expect(calls).toBe(2);

    await tasks.transition(created.id, "in_progress");
    expect(calls).toBe(3);

    await tasks.setRoute(created.id, { agentProfileId: "agent-any" });
    expect(calls).toBe(4);

    const other = await tasks.create({ title: "Needs the first" });
    expect(calls).toBe(5);

    await tasks.setDependencies(other.id, [created.id]);
    expect(calls).toBe(6);

    stopThrowing();
    stopCounting();
    await tasks.update(other.id, { title: "Silent" });
    expect(calls).toBe(6);
  });

  it("needs that are not done are counted", async () => {
    const { tasks } = unit;
    const first = await tasks.create({ title: "First need" });
    const second = await tasks.create({ title: "Second need" });
    const waiting = await tasks.create({ title: "Waiting task" });
    await tasks.setDependencies(waiting.id, [first.id, second.id]);

    let listed = await tasks.list({ parentId: waiting.parentId });
    expect(listed.find((task) => task.id === waiting.id)?.openNeeds).toBe(2);

    await tasks.transition(first.id, "in_progress");
    await tasks.transition(first.id, "in_review");
    await tasks.transition(first.id, "done");

    listed = await tasks.list({ parentId: waiting.parentId });
    expect(listed.find((task) => task.id === waiting.id)?.openNeeds).toBe(1);
  });

  it("the filter of a conversation takes its main tasks and all below", async () => {
    const { tasks } = unit;
    const main = await tasks.create({ title: "Main of the conversation" });
    const child = await tasks.create({ title: "Child", parentId: main.id });
    const grandchild = await tasks.create({ title: "Grandchild", parentId: child.id });
    await tasks.settle(main.id, { sessionId: "conv-1" });

    const otherMain = await tasks.create({ title: "Main of another conversation" });
    const otherChild = await tasks.create({ title: "Child of the other", parentId: otherMain.id });
    await tasks.settle(otherMain.id, { sessionId: "conv-2" });

    const free = await tasks.create({ title: "Task without a conversation" });

    const listed = await tasks.list({ sessionId: "conv-1" });
    expect(listed.map((task) => task.id).sort()).toEqual(
      [main.id, child.id, grandchild.id].sort()
    );
    expect(listed.map((task) => task.id)).not.toContain(otherChild.id);
    expect(listed.map((task) => task.id)).not.toContain(free.id);
  });
});
