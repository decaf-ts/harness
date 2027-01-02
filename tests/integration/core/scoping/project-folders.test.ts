import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, type Repo } from "@decaf-ts/core";
import { TaskError, TaskRouteReferenceError } from "../../../../src/backend/core/task/errors";
import { Project } from "../../../../src/backend/core/project/models";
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

describe("the folders of a project over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-project-folders");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("a second folder is kept and the main one comes first", async () => {
    const { projects } = unit;
    const main = await unit.newWorkspace("Main");
    const second = await unit.newWorkspace("Second");
    const third = await unit.newWorkspace("Third");
    const project = await projects.create({
      name: "Alpha",
      key: "ALP",
      workspaceId: main,
    });
    expect(project.workspaceIds).toEqual([main]);

    let changes = 0;
    const stop = projects.onChange(() => {
      changes += 1;
    });
    const added = await projects.addWorkspace(project.id, second);
    expect(added.workspaceId).toBe(main);
    expect(added.workspaceIds).toEqual([main, second]);
    expect(changes).toBe(1);
    stop();

    const fourth = await unit.newWorkspace("Fourth");
    const fifth = await unit.newWorkspace("Fifth");
    const created = await projects.create({
      name: "Beta",
      key: "BET",
      workspaceIds: [third, fourth],
    });
    expect(created.workspaceId).toBe(third);
    expect(created.workspaceIds).toEqual([third, fourth]);

    const sixth = await unit.newWorkspace("Sixth");
    const named = await projects.create({
      name: "Gamma",
      key: "GAM",
      workspaceId: fifth,
      workspaceIds: [sixth, fifth],
    });
    expect(named.workspaceId).toBe(fifth);
    expect(named.workspaceIds).toEqual([fifth, sixth]);
  });

  it("[C6] adding a folder of another project moves it and the old main gives place to the next", async () => {
    const { projects } = unit;
    const folder = await unit.newWorkspace("Taken");
    const second = await unit.newWorkspace("Second");
    const owner = await projects.create({
      name: "Owner",
      key: "OWN",
      workspaceIds: [folder, second],
    });
    const other = await projects.create({ name: "Other", key: "OTH" });

    const moved = await projects.addWorkspace(other.id, folder);
    expect(moved.workspaceId).toBe(folder);
    expect(moved.workspaceIds).toEqual([folder]);

    const former = await projects.get(owner.id);
    expect(former.workspaceId).toBe(second);
    expect(former.workspaceIds).toEqual([second]);
    await expect(projects.listByWorkspace(folder)).resolves.toEqual([
      expect.objectContaining({ id: other.id }),
    ]);
  });

  it("[C6] creating a project with a folder of another project moves it", async () => {
    const { projects } = unit;
    const folder = await unit.newWorkspace("Shared");
    const owner = await projects.create({
      name: "Owner",
      key: "OWN",
      workspaceId: folder,
    });

    const created = await projects.create({
      name: "Third",
      key: "THD",
      workspaceIds: [folder],
    });
    expect(created.workspaceId).toBe(folder);
    expect(created.workspaceIds).toEqual([folder]);

    const former = await projects.get(owner.id);
    expect(former.workspaceId).toBeUndefined();
    expect(former.workspaceIds).toEqual([]);
    await expect(projects.listByWorkspace(folder)).resolves.toEqual([
      expect.objectContaining({ id: created.id }),
    ]);
  });

  it("[C6] patching and assigning the main folder move it from another project", async () => {
    const { projects } = unit;
    const first = await unit.newWorkspace("First");
    const second = await unit.newWorkspace("Second");
    const owner = await projects.create({
      name: "Owner",
      key: "OWN",
      workspaceId: first,
    });
    const receiver = await projects.create({ name: "Recv", key: "RCV" });

    const patched = await projects.update(receiver.id, { workspaceId: first });
    expect(patched.workspaceId).toBe(first);
    await expect(projects.get(owner.id)).resolves.toMatchObject({
      workspaceId: undefined,
      workspaceIds: [],
    });

    const assigned = await projects.assignWorkspace(owner.id, second);
    expect(assigned.workspaceId).toBe(second);
    const movedAgain = await projects.assignWorkspace(receiver.id, second, {
      reassign: true,
    });
    expect(movedAgain.workspaceId).toBe(second);
    await expect(projects.get(owner.id)).resolves.toMatchObject({
      workspaceId: undefined,
      workspaceIds: [],
    });
    await expect(projects.listByWorkspace(second)).resolves.toEqual([
      expect.objectContaining({ id: receiver.id }),
    ]);
  });

  it("[C7] a main checkout leaving Default takes its linked worktrees with it", async () => {
    const { projects, registry } = unit;
    const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-worktree-project-")));
    try {
      const mainPath = join(root, "main");
      const worktreePath = join(root, "wt");
      mkdirSync(join(mainPath, ".git", "worktrees", "wt"), { recursive: true });
      mkdirSync(worktreePath, { recursive: true });
      writeFileSync(
        join(worktreePath, ".git"),
        `gitdir: ${join(mainPath, ".git", "worktrees", "wt")}\n`,
        "utf8"
      );
      const main = (await registry.create({ path: mainPath, title: "Main" })).workspace.workspaceId;
      const worktree = (await registry.create({ path: worktreePath, title: "WT" })).workspace.workspaceId;
      await projects.ensureDefault();
      await projects.addWorkspace("default", main);
      await projects.addWorkspace("default", worktree);
      const next = await projects.create({ name: "Next", key: "NXT" });

      const moved = await projects.addWorkspace(next.id, main);
      expect(moved.workspaceId).toBe(main);
      const former = await projects.get("default");
      expect(former.workspaceId).toBeUndefined();
      expect(former.workspaceIds).toEqual([]);
      await expect(projects.projectOf({ workspaceId: worktree })).resolves.toBe(next.id);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("[C7] reassigning the main folder takes the old main's linked worktrees with it", async () => {
    const { projects, registry } = unit;
    const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-worktree-assign-")));
    try {
      const mainPath = join(root, "main");
      const worktreePath = join(root, "wt");
      mkdirSync(join(mainPath, ".git", "worktrees", "wt"), { recursive: true });
      mkdirSync(worktreePath, { recursive: true });
      writeFileSync(
        join(worktreePath, ".git"),
        `gitdir: ${join(mainPath, ".git", "worktrees", "wt")}\n`,
        "utf8"
      );
      const main = (await registry.create({ path: mainPath, title: "Main" })).workspace.workspaceId;
      const worktree = (await registry.create({ path: worktreePath, title: "WT" })).workspace.workspaceId;
      const other = await unit.newWorkspace("Other");
      const project = await projects.create({
        name: "Assign",
        key: "ASG",
        workspaceId: main,
      });
      await projects.addWorkspace(project.id, worktree);

      const assigned = await projects.assignWorkspace(project.id, other, {
        reassign: true,
      });
      expect(assigned.workspaceId).toBe(other);
      expect(assigned.workspaceIds).toEqual([other]);
      await expect(projects.projectOf({ workspaceId: worktree })).resolves.toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("two folders at the same time are both kept", async () => {
    const { projects } = unit;
    const first = await unit.newWorkspace("First");
    const second = await unit.newWorkspace("Second");
    const project = await projects.create({ name: "Concurrent", key: "CON" });

    await Promise.all([
      projects.addWorkspace(project.id, first),
      projects.addWorkspace(project.id, second),
    ]);

    const reread = await projects.get(project.id);
    expect(reread.workspaceIds).toHaveLength(2);
    expect([...reread.workspaceIds].sort()).toEqual(
      [first, second].sort()
    );
  });

  it("the next folder takes the place of the main one", async () => {
    const { projects } = unit;
    const main = await unit.newWorkspace("Main");
    const second = await unit.newWorkspace("Second");
    const third = await unit.newWorkspace("Third");
    const project = await projects.create({
      name: "Ordered",
      key: "ORD",
      workspaceIds: [main, second],
    });
    await projects.addWorkspace(project.id, third);

    const withoutMain = await projects.removeWorkspace(project.id, main);
    expect(withoutMain.workspaceId).toBe(second);
    expect(withoutMain.workspaceIds).toEqual([second, third]);

    const withoutSecond = await projects.removeWorkspace(project.id, second);
    expect(withoutSecond.workspaceId).toBe(third);
    expect(withoutSecond.workspaceIds).toEqual([third]);

    const withoutThird = await projects.removeWorkspace(project.id, third);
    expect(withoutThird.workspaceId).toBeUndefined();
    expect(withoutThird.workspaceIds).toEqual([]);

    const absent = await projects.removeWorkspace(project.id, main);
    expect(absent.workspaceIds).toEqual([]);
  });

  it("an older row reads its one folder and is not written", async () => {
    const { projects, alias } = unit;
    const main = await unit.newWorkspace("Legacy");
    const at = Date.now();
    const repo = Repository.forModel<Project, Repo<Project>>(Project, alias);
    await repo.create(
      new Project({
        id: "legacy-project",
        name: "Legacy",
        key: "LEG",
        workspaceId: main,
        visibility: "team",
        createdAt: at,
        updatedAt: at,
      })
    );
    const before = await repo.read("legacy-project");

    const view = await projects.get("legacy-project");
    expect(view.workspaceId).toBe(main);
    expect(view.workspaceIds).toEqual([main]);

    const after = await repo.read("legacy-project");
    expect(JSON.parse(JSON.stringify(after))).toEqual(
      JSON.parse(JSON.stringify(before))
    );
    expect(after.workspaceIds).toBeUndefined();
  });

  it("a task takes any folder of its project and refuses one of another with 422", async () => {
    const { projects, tasks } = unit;
    const main = await unit.newWorkspace("Main");
    const second = await unit.newWorkspace("Second");
    const foreign = await unit.newWorkspace("Foreign");
    const project = await projects.create({
      name: "Tasks",
      key: "TSK",
      workspaceIds: [main, second],
    });

    const accepted = await tasks.create({
      title: "In the second folder",
      projectId: project.id,
      workspaceId: second,
    });
    expect(accepted.workspaceId).toBe(second);
    expect(accepted.projectId).toBe(project.id);

    const refused = await rejection(
      tasks.create({
        title: "In another project's folder",
        projectId: project.id,
        workspaceId: foreign,
      })
    );
    expect(refused).toBeInstanceOf(TaskRouteReferenceError);
    expect((refused as TaskError).code).toBe(422);
  });

  it("a cleared description stays cleared", async () => {
    const { projects } = unit;
    const project = await projects.create({
      name: "Clear",
      key: "CLR",
      description: "Keep for now",
    });

    const cleared = await projects.update(project.id, { description: "" });
    expect(cleared.description).toBeUndefined();
    await expect(projects.get(project.id)).resolves.toMatchObject({
      description: undefined,
    });
  });
});
