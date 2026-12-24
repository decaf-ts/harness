import "reflect-metadata";
import { TaskError } from "../../../../src/backend/core/task/errors";
import { bootScopingUnit, type ScopingUnit } from "./support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("project ↔ workspace assignment over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-scoping-assignment");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("assigns a project workspace and returns it from the reverse lookup", async () => {
    const { projects } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({ name: "Project", key: "PROJ" });

    const assigned = await projects.assignWorkspace(project.id, workspaceId);
    expect(assigned.workspaceId).toBe(workspaceId);

    await expect(projects.listByWorkspace(workspaceId)).resolves.toEqual([
      expect.objectContaining({ id: project.id, workspaceId }),
    ]);
  });

  it("rejects a reassignment without reassign and moves with reassign", async () => {
    const { projects } = unit;
    const first = await unit.newWorkspace("First");
    const second = await unit.newWorkspace("Second");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId: first,
    });

    const conflict = await rejection(
      projects.assignWorkspace(project.id, second)
    );
    expect(conflict).toBeInstanceOf(TaskError);
    expect((conflict as TaskError).code).toBe(409);
    await expect(projects.listByWorkspace(first)).resolves.toHaveLength(1);

    const moved = await projects.assignWorkspace(project.id, second, {
      reassign: true,
    });
    expect(moved.workspaceId).toBe(second);
    await expect(projects.listByWorkspace(first)).resolves.toEqual([]);
    await expect(projects.listByWorkspace(second)).resolves.toEqual([
      expect.objectContaining({ id: project.id, workspaceId: second }),
    ]);
  });

  it("returns 404 for an unknown workspace or project", async () => {
    const { projects } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({ name: "Project", key: "PROJ" });

    const unknownWorkspace = await rejection(
      projects.assignWorkspace(project.id, "workspace-missing")
    );
    expect((unknownWorkspace as TaskError).code).toBe(404);

    const unknownProject = await rejection(
      projects.assignWorkspace("project-missing", workspaceId)
    );
    expect((unknownProject as TaskError).code).toBe(404);

    const createUnknownWorkspace = await rejection(
      projects.create({
        name: "Other",
        key: "OTHER",
        workspaceId: "workspace-missing",
      })
    );
    expect((createUnknownWorkspace as TaskError).code).toBe(404);

    const updateUnknownWorkspace = await rejection(
      projects.update(project.id, { workspaceId: "workspace-missing" })
    );
    expect((updateUnknownWorkspace as TaskError).code).toBe(404);
  });

  it("refuses to clear a project through the wrong workspace", async () => {
    const { projects } = unit;
    const first = await unit.newWorkspace("First");
    const second = await unit.newWorkspace("Second");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId: first,
    });

    const error = await rejection(projects.clearWorkspace(project.id, second));
    expect((error as TaskError).code).toBe(409);
    await expect(projects.get(project.id)).resolves.toMatchObject({
      workspaceId: first,
    });
  });

  it("clears a project workspace (finding: the source keeps the old workspace id)", async () => {
    const { projects } = unit;
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });

    const cleared = await projects.clearWorkspace(project.id);

    expect(cleared.workspaceId).toBeUndefined();
    const reread = await projects.get(project.id);
    expect(reread.workspaceId).toBeUndefined();
    await expect(projects.listByWorkspace(workspaceId)).resolves.toEqual([]);
  });
});
