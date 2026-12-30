/**
 * @module harness/tests/integration/core/board/board-service-project-attribution
 * @summary Regression coverage for SAA-3933: project/workspace-scoped board
 * intake must attribute imported tasks to the selected project. Exercises the
 * real BoardService, TaskService, ProjectService, and effective-binding
 * resolver on a fresh RAM adapter with a deterministic fake Jira provider; no
 * internal mocks.
 */

import "reflect-metadata";
import type { BoardSourceProvider } from "../../../../src/backend/core/board/types";
import type { ExternalTaskInput } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const JIRA_ITEMS: ExternalTaskInput[] = [
  {
    externalId: "DECAF-1",
    title: "First imported task",
    description: "Imported from Jira",
    externalUrl: "https://jira.example/browse/DECAF-1",
  },
  {
    externalId: "DECAF-2",
    title: "Second imported task",
    description: "Imported from Jira",
    externalUrl: "https://jira.example/browse/DECAF-2",
  },
];

function fakeJiraProvider(
  items: ExternalTaskInput[] = JIRA_ITEMS
): BoardSourceProvider {
  return {
    id: "jira",
    title: "Jira",
    provider: "jira",
    source: "jira",
    async intake(): Promise<ExternalTaskInput[]> {
      return items.map((item) => ({ ...item }));
    },
  };
}

function flattenColumns(view: {
  columns: Array<{ tasks: Array<{ externalId?: string }> }>;
}): Array<{ externalId?: string }> {
  return view.columns.flatMap((column) => column.tasks);
}

describe("BoardService project-scoped intake attribution (integration)", () => {
  let unit: ScopingUnit;
  let disposeProvider: () => void;

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-project-attribution");
    disposeProvider = unit.sources.register(fakeJiraProvider());
  });

  afterEach(async () => {
    disposeProvider();
    await unit.dispose();
  });

  it("attributes newly imported tasks to the selected project", async () => {
    const { projects, integrations, board, tasks } = unit;
    const workspaceId = await unit.newWorkspace("Attribution");
    const project = await projects.create({
      name: "Attribution Project",
      key: "ATTR",
      workspaceId,
    });
    await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "ATTR" },
    });

    const result = await board.intake("jira", { projectId: project.id });

    expect(result.imported).toHaveLength(2);
    for (const task of result.imported) {
      expect(task.projectId).toBe(project.id);
    }

    const scoped = await tasks.list({ projectId: project.id });
    expect(scoped).toHaveLength(2);
    expect(scoped.map((task) => task.externalId).sort()).toEqual([
      "DECAF-1",
      "DECAF-2",
    ]);

    const view = await board.view({ projectId: project.id });
    const cards = flattenColumns(view);
    expect(cards).toHaveLength(2);
    expect(cards.map((card) => card.externalId).sort()).toEqual([
      "DECAF-1",
      "DECAF-2",
    ]);
  });

  it("keeps the same rows and project association on an idempotent re-run", async () => {
    const { projects, integrations, board, tasks } = unit;
    const workspaceId = await unit.newWorkspace("Idempotent");
    const project = await projects.create({
      name: "Idempotent Project",
      key: "IDEM",
      workspaceId,
    });
    await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "IDEM" },
    });

    const first = await board.intake("jira", { projectId: project.id });
    const firstIds = first.imported.map((task) => task.id).sort();

    const second = await board.intake("jira", { projectId: project.id });

    expect(second.imported).toHaveLength(2);
    expect(second.imported.map((task) => task.id).sort()).toEqual(firstIds);
    for (const task of second.imported) {
      expect(task.projectId).toBe(project.id);
    }

    const rows = await tasks.list({ projectId: project.id });
    expect(rows).toHaveLength(2);
    expect(rows.map((task) => task.id).sort()).toEqual(firstIds);
  });

  it("reconciles previously imported global rows into the selected project", async () => {
    const { projects, integrations, board, tasks } = unit;
    const workspaceId = await unit.newWorkspace("Reconcile");
    const project = await projects.create({
      name: "Reconcile Project",
      key: "RECON",
      workspaceId,
    });
    await integrations.create("project", project.id, {
      provider: "jira",
      config: { projectKey: "RECON" },
    });

    const global = await board.intake("jira");
    expect(global.imported).toHaveLength(2);
    for (const task of global.imported) {
      expect(task.projectId).toBeUndefined();
    }
    const globalIds = global.imported.map((task) => task.id).sort();

    const scoped = await board.intake("jira", { projectId: project.id });

    expect(scoped.imported).toHaveLength(2);
    expect(scoped.imported.map((task) => task.id).sort()).toEqual(globalIds);
    for (const task of scoped.imported) {
      expect(task.projectId).toBe(project.id);
    }

    const rows = await tasks.list();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.projectId).toBe(project.id);
    }
  });

  it("attributes a workspace-only intake when exactly one project is assigned", async () => {
    const { projects, integrations, board, tasks } = unit;
    const workspaceId = await unit.newWorkspace("Single Project");
    const project = await projects.create({
      name: "Sole Project",
      key: "SOLE",
      workspaceId,
    });
    await integrations.create("workspace", workspaceId, {
      provider: "jira",
      config: { projectKey: "SOLE" },
    });

    const result = await board.intake("jira", { workspaceId });

    expect(result.imported).toHaveLength(2);
    for (const task of result.imported) {
      expect(task.projectId).toBe(project.id);
    }
    expect(await tasks.list({ projectId: project.id })).toHaveLength(2);
  });

  it("imports without attribution when the workspace has no projects", async () => {
    const { integrations, board, tasks } = unit;
    const workspaceId = await unit.newWorkspace("Empty Workspace");
    await integrations.create("workspace", workspaceId, {
      provider: "jira",
      config: { projectKey: "EMPTY" },
    });

    const result = await board.intake("jira", { workspaceId });

    expect(result.imported).toHaveLength(2);
    for (const task of result.imported) {
      expect(task.projectId).toBeUndefined();
    }
    const rows = await tasks.list({ source: "jira" });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.projectId).toBeUndefined();
    }
  });

  it("imports without attribution when the workspace has ambiguous projects", async () => {
    const { projects, integrations, board, tasks } = unit;
    const workspaceId = await unit.newWorkspace("Ambiguous Workspace");
    await projects.create({ name: "Alpha", key: "ALPHA", workspaceId });
    await projects.create({ name: "Beta", key: "BETA", workspaceId });
    await integrations.create("workspace", workspaceId, {
      provider: "jira",
      config: { projectKey: "AMB" },
    });

    const result = await board.intake("jira", { workspaceId });

    expect(result.imported).toHaveLength(2);
    for (const task of result.imported) {
      expect(task.projectId).toBeUndefined();
    }
    const rows = await tasks.list({ source: "jira" });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.projectId).toBeUndefined();
    }
  });
});
