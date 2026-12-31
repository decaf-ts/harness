import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService, Repository, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workflow/WorkflowService";
import "../../../../src/backend/core/workflow/WorkflowTriggerService";
import { registerCardEvents } from "../../../../src/backend/core/workflow/cardEvents";
import { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import { WorkflowTriggerService } from "../../../../src/backend/core/workflow/WorkflowTriggerService";
import {
  Workflow,
  WorkflowRun,
  WorkflowTriggerEvent,
  WorkflowTriggerRow,
  WorkflowVersion,
} from "../../../../src/backend/core/workflow/models";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import "../../../../src/backend/core/interaction/PermissionPresetService";
import "../../../../src/backend/core/studio/AgentProfileService";
import "../../../../src/backend/core/board/BoardColumnService";
import { BoardColumnService } from "../../../../src/backend/core/board/BoardColumnService";
import { BoardColumnRow } from "../../../../src/backend/core/board/models";
import "../../../../src/backend/core/project/ProjectService";
import type { ProjectService } from "../../../../src/backend/core/project/ProjectService";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import "../../../../src/backend/core/task/TaskService";
import { TaskService } from "../../../../src/backend/core/task/TaskService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { Task, TaskDependency, TaskMessage } from "../../../../src/backend/core/task/models";
import { Project } from "../../../../src/backend/core/project/models";
import { WorkspaceRecord, WorkspaceRegistryState } from "../../../../src/backend/core/workspace/models";
import { sleep, waitFor } from "../../../unit/core/tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const COLUMN_GONE = "The column of this trigger does not exist any more";

const SERVICE_KEYS = [
  "harness-workflows",
  "harness-workflow-triggers",
  "harness-agent-profiles",
  "harness-projects",
  "harness-workspace-registry",
  "harness-permissions",
  "harness-cost",
  "harness-board-columns",
  "harness-board",
  "harness-tasks",
  "harness-task-flow",
];

const MODELS = [
  Workflow,
  WorkflowVersion,
  WorkflowRun,
  WorkflowTriggerRow,
  WorkflowTriggerEvent,
  BoardColumnRow,
  Task,
  TaskDependency,
  TaskMessage,
  Project,
  WorkspaceRecord,
  WorkspaceRegistryState,
];

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

function resetCaches(): void {
  const cache = registryCache();
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  for (const model of MODELS) {
    for (const name of [model.name, `${model.name}Service`]) {
      const entry = cache[Symbol.for(name)];
      if (entry) entry.instance = undefined;
    }
  }
  const repositories = (Repository as unknown as {
    _cache?: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) delete repositories[key];
  for (const model of MODELS) {
    try {
      const service = ModelService.forModel(model) as unknown as {
        _repository?: unknown;
      };
      service._repository = undefined;
    } catch {
      // A model that is not bound yet stays so.
    }
  }
}

interface CardUnit {
  alias: string;
  workflows: WorkflowService;
  triggers: WorkflowTriggerService;
  columns: BoardColumnService;
  tasks: TaskService;
  flow: TaskFlowService;
  projects: ProjectService;
  projectId: string;
  projectId2: string;
  releaseSurface: () => void;
  dispose(): Promise<void>;
}

async function bootUnit(prefix: string): Promise<CardUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetCaches();
  const stops: Array<() => void> = [];
  const roots: string[] = [];
  const registry = Service.get<WorkspaceRegistry>("harness-workspace-registry");
  const disposeRegistry = await registry.initialize(
    {},
    {
      adapter: "ram",
      alias,
      watch: false,
      allowedRoots: [tmpdir()],
    }
  );
  const path = mkdtempSync(join(tmpdir(), `harness-card-ws-${prefix}-`));
  roots.push(path);
  const workspace = await registry.create({ path, title: "Card workspace" });
  const projects = Service.get<ProjectService>("harness-projects");
  const projectId = (
    await projects.create({
      name: "Card project",
      key: "CRD",
      workspaceId: workspace.workspace.workspaceId,
    })
  ).id;
  const projectId2 = (
    await projects.create({
      name: "Other project",
      key: "OTH",
      workspaceId: workspace.workspace.workspaceId,
    })
  ).id;
  const workflows = Service.get<WorkflowService>("harness-workflows");
  const triggers = Service.get<WorkflowTriggerService>(
    "harness-workflow-triggers"
  );
  const columns = Service.get<BoardColumnService>("harness-board-columns");
  const tasks = Service.get<TaskService>("harness-tasks");
  const flow = new TaskFlowService();
  stops.push(
    flow.initialize({
      tasks,
      runs: { onRunEnd: () => () => undefined } as any,
      profiles: {} as any,
      permissions: {
        approveAgentStart: async () => undefined,
      } as any,
      sessions: { isClosing: () => false } as any,
    })
  );
  stops.push(
    triggers.initialize({
      workflows,
      projects,
      now: () => Date.now(),
    })
  );
  const releaseSurface = triggers.useSurface();
  stops.push(
    registerCardEvents({
      tasks,
      flow,
      columns,
      triggers,
    })
  );
  return {
    alias,
    workflows,
    triggers,
    columns,
    tasks,
    flow,
    projects,
    projectId,
    projectId2,
    releaseSurface,
    async dispose(): Promise<void> {
      releaseSurface();
      for (const stop of stops.splice(0).reverse()) stop();
      disposeRegistry();
      await (
        adapter as unknown as { shutdown?: () => Promise<void> }
      ).shutdown?.();
      Adapter.unregister(alias);
      for (const root of roots) rmSync(root, { recursive: true, force: true });
      resetCaches();
    },
  };
}

function notifyDoc(
  trigger: NonNullable<WorkflowDocument["nodes"][number]["trigger"]>,
  message = "ran {{event.text}}"
): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger", trigger },
      { id: "notify", kind: "notify", message },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

async function on(
  u: CardUnit,
  document: WorkflowDocument,
  options: {
    projectId?: string;
    name?: string;
    atOnce?: number;
    perHour?: number;
  } = {}
): Promise<string> {
  const created = await u.workflows.create({
    name: options.name ?? "Card workflow",
    document,
    ...(options.projectId ? { projectId: options.projectId } : {}),
  });
  await u.workflows.publish(created.id);
  await u.triggers.set(
    created.id,
    {
      on: true,
      ...(options.atOnce !== undefined ? { atOnce: options.atOnce } : {}),
      ...(options.perHour !== undefined ? { perHour: options.perHour } : {}),
    },
    {}
  );
  return created.id;
}

async function runsOf(
  u: CardUnit,
  workflowId: string,
  count: number
) {
  return waitFor(
    async () => u.workflows.listRuns(workflowId),
    (list) =>
      list.length >= count && list.every((run) => run.status !== "running"),
    5_000,
    10
  );
}

const units: CardUnit[] = [];

async function unit(prefix: string): Promise<CardUnit> {
  const booted = await bootUnit(prefix);
  units.push(booted);
  return booted;
}

afterEach(async () => {
  while (units.length) await units.pop()!.dispose();
});

describe("cards that start the workflows that wait for them", () => {
  it("starts by the table", async () => {
    const u = await unit("card-table");

    // created
    const created = await on(
      u,
      notifyDoc({ kind: "task", event: "created" }),
      { projectId: u.projectId }
    );
    await u.tasks.create({ title: "A", projectId: u.projectId });
    await runsOf(u, created, 1);

    // moved to the column
    const qa = await u.columns.create({
      projectId: u.projectId,
      title: "QA",
      status: "in_review",
    });
    const moved = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: qa.id }),
      { projectId: u.projectId }
    );
    const card = await u.tasks.create({
      title: "B",
      projectId: u.projectId,
      status: "in_progress",
    });
    await u.tasks.transition(card.id, "in_review");
    await u.tasks.place(card.id, { columnId: qa.id, status: "in_review" });
    const movedRuns = await runsOf(u, moved, 1);
    const movedEvent = (movedRuns[0].variables as any)?.event;
    expect(movedEvent.card.id).toBe(card.id);
    expect(movedEvent.columnId).toBe(qa.id);
    expect(movedEvent.column).toBe("QA");
    expect(movedEvent.status).toBe("in_review");

    // moved to another column
    const other = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: qa.id }),
      { projectId: u.projectId }
    );
    const cardToBase = await u.tasks.create({
      title: "C",
      projectId: u.projectId,
      status: "in_progress",
    });
    await u.tasks.transition(cardToBase.id, "in_review");
    await sleep(100);
    expect(await u.workflows.listRuns(other)).toHaveLength(0);

    // approved
    const approved = await on(
      u,
      notifyDoc({ kind: "task", event: "approved" }),
      { projectId: u.projectId }
    );
    const cardDone = await u.tasks.create({
      title: "D",
      projectId: u.projectId,
      status: "in_review",
    });
    await u.tasks.transition(cardDone.id, "done");
    const approvedRuns = await runsOf(u, approved, 1);
    const approvedEvent = (approvedRuns[0].variables as any)?.event;
    expect(approvedEvent.event).toBe("approved");
    expect(approvedEvent.status).toBe("done");
    expect(approvedEvent.card.status).toBe("done");

    // source
    const bySource = await on(
      u,
      notifyDoc({ kind: "task", event: "created", source: "jira" }),
      { projectId: u.projectId }
    );
    await u.tasks.create({ title: "local", projectId: u.projectId });
    await sleep(100);
    expect(await u.workflows.listRuns(bySource)).toHaveLength(0);
    await u.tasks.create({
      title: "jira",
      projectId: u.projectId,
      source: "jira",
    });
    await runsOf(u, bySource, 1);

    // label
    const byLabel = await on(
      u,
      notifyDoc({ kind: "task", event: "created", label: "urgent" }),
      { projectId: u.projectId }
    );
    await u.tasks.create({ title: "plain", projectId: u.projectId });
    await sleep(100);
    expect(await u.workflows.listRuns(byLabel)).toHaveLength(0);
    await u.tasks.create({
      title: "urgent",
      projectId: u.projectId,
      labels: ["urgent"],
    });
    await runsOf(u, byLabel, 1);

    // other project
    const byProject = await on(
      u,
      notifyDoc({ kind: "task", event: "created" }),
      { projectId: u.projectId }
    );
    await u.tasks.create({ title: "other", projectId: u.projectId2 });
    await sleep(100);
    expect(await u.workflows.listRuns(byProject)).toHaveLength(0);
    await u.tasks.create({ title: "mine", projectId: u.projectId });
    await runsOf(u, byProject, 1);

    // no project
    const anyProject = await on(u, notifyDoc({ kind: "task", event: "created" }));
    await u.tasks.create({ title: "elsewhere", projectId: u.projectId2 });
    await runsOf(u, anyProject, 1);

    // two at once
    const first = await on(u, notifyDoc({ kind: "task", event: "created" }), {
      projectId: u.projectId,
    });
    const second = await on(u, notifyDoc({ kind: "task", event: "created" }), {
      projectId: u.projectId,
    });
    await u.tasks.create({ title: "shared", projectId: u.projectId });
    await runsOf(u, first, 1);
    await runsOf(u, second, 1);
  });

  it("a workflow with no project accepts a column of a project", async () => {
    const u = await unit("card-projectless");
    const qa = await u.columns.create({
      projectId: u.projectId,
      title: "QA",
      status: "in_review",
    });
    const id = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: qa.id })
    );
    await u.columns.changed();
    await sleep(100);
    expect((await u.triggers.view(id)).paused).toBeUndefined();
    const card = await u.tasks.create({
      title: "Elsewhere",
      projectId: u.projectId,
      status: "in_progress",
    });
    await u.tasks.transition(card.id, "in_review");
    await u.tasks.place(card.id, { columnId: qa.id, status: "in_review" });
    const runs = await runsOf(u, id, 1);
    expect(runs).toHaveLength(1);
    expect((runs[0].variables as any)?.event?.columnId).toBe(qa.id);
    expect((await u.triggers.view(id)).paused).toBeUndefined();
  });

  it("a workflow with no project pauses when its column is gone", async () => {
    const u = await unit("card-projectless-gone");
    const all = await u.columns.create({
      title: "ALLQA",
      status: "in_review",
    });
    const allId = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: all.id })
    );
    await u.columns.remove(all.id);
    await waitFor(
      async () => u.triggers.view(allId),
      (view) => view.paused === COLUMN_GONE,
      5_000,
      10
    );

    const contributed: unknown[] = [
      {
        kind: "boardColumn",
        pluginId: "acme",
        id: "qa",
        title: "QA",
        accepts: "in_review",
        order: 45,
      },
    ];
    const stopContributed = u.columns.useContributed(() => contributed);
    try {
      const pluginId = await on(
        u,
        notifyDoc({ kind: "task", event: "moved", columnId: "acme:qa" })
      );
      contributed.splice(0);
      u.columns.changed();
      await waitFor(
        async () => u.triggers.view(pluginId),
        (view) => view.paused === COLUMN_GONE,
        5_000,
        10
      );
    } finally {
      stopContributed();
    }
  });

  it("a column that is gone pauses it", async () => {
    const u = await unit("card-gone");
    const qa = await u.columns.create({
      projectId: u.projectId,
      title: "QA",
      status: "in_review",
    });
    const id = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: qa.id }),
      { projectId: u.projectId }
    );
    await u.columns.change(qa.id, { projectId: u.projectId, hidden: true });
    await sleep(100);
    expect((await u.triggers.view(id)).paused).toBeUndefined();

    await u.columns.remove(qa.id, { projectId: u.projectId });
    await waitFor(
      async () => u.triggers.view(id),
      (view) => view.paused === COLUMN_GONE,
      5_000,
      10
    );

    const col = await u.columns.create({
      projectId: u.projectId,
      title: "Rev",
      status: "in_review",
    });
    const second = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: col.id }),
      { projectId: u.projectId }
    );
    await ModelService.forModel(BoardColumnRow).delete(
      `${u.projectId}:${col.id}`
    );
    await u.triggers.fire({
      id: "gone-1",
      kind: "task",
      text: "a move",
      projectId: u.projectId,
      data: { event: "moved", columnId: col.id },
    });
    await waitFor(
      async () => u.triggers.view(second),
      (view) => view.paused === COLUMN_GONE,
      5_000,
      10
    );
  });

  it("what is on no board starts nothing", async () => {
    const u = await unit("card-offboard");
    const id = await on(
      u,
      notifyDoc({ kind: "task", event: "created" }),
      { projectId: u.projectId }
    );
    await u.tasks.create({
      title: "A question",
      projectId: u.projectId,
      kind: "consult",
      status: "in_progress",
    });
    const now = Date.now();
    await u.tasks.putListRow(
      new Task({
        id: randomUUID(),
        title: "A list row",
        status: "todo",
        priority: "medium",
        source: "local",
        order: 0,
        kind: "list",
        createdAt: now,
        updatedAt: now,
      })
    );
    await sleep(150);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);
  });

  it("a drop to a column of another status starts it once, with the last column", async () => {
    const u = await unit("card-drop");
    const qa = await u.columns.create({
      projectId: u.projectId,
      title: "QA",
      status: "in_review",
    });
    const last = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: qa.id }),
      { projectId: u.projectId }
    );
    const base = await on(
      u,
      notifyDoc({ kind: "task", event: "moved", columnId: "in_review" }),
      { projectId: u.projectId }
    );
    const card = await u.tasks.create({
      title: "Drop",
      projectId: u.projectId,
      status: "in_progress",
    });
    let release: () => void = () => undefined;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    const originalPlace = u.tasks.place.bind(u.tasks);
    const mutable = u.tasks as unknown as {
      place: typeof u.tasks.place;
    };
    mutable.place = async (...args) => {
      if (!held) {
        held = true;
        await barrier;
      }
      return originalPlace(...args);
    };
    try {
      const moving = u.flow.move(card.id, "in_review", {
        by: "person",
        column: {
          id: qa.id,
          status: qa.status,
          title: qa.title,
          origin: qa.origin,
        },
      });
      await waitFor(async () => held, (value) => value, 5_000, 10);
      release();
      await moving;
    } finally {
      mutable.place = originalPlace;
    }
    const runs = await runsOf(u, last, 1);
    await sleep(100);
    expect(runs).toHaveLength(1);
    expect(await u.workflows.listRuns(base)).toHaveLength(0);
    const event = (runs[0].variables as any)?.event;
    expect(event.columnId).toBe(qa.id);
    expect(event.column).toBe("QA");
    expect(event.text).toBe('Card "Drop" moved to QA');
  });

  it("a card given to the workflow does not start it, and its end does not either", async () => {
    const u = await unit("card-given");
    const own = await on(
      u,
      notifyDoc({ kind: "task", event: "moved" }),
      { projectId: u.projectId }
    );
    const other = await on(
      u,
      notifyDoc({ kind: "task", event: "moved" }),
      { projectId: u.projectId }
    );
    const card = await u.tasks.create({
      title: "Given",
      projectId: u.projectId,
      status: "backlog",
    });
    await u.tasks.setRoute(card.id, { workflowId: own });
    await u.tasks.transition(card.id, "todo");
    await runsOf(u, other, 1);
    await sleep(100);
    expect(await u.workflows.listRuns(own)).toHaveLength(0);

    const ending = await u.tasks.create({
      title: "Ended",
      projectId: u.projectId,
      status: "in_review",
    });
    await u.tasks.setRoute(ending.id, { workflowId: own });
    await u.tasks.transition(ending.id, "done");
    await runsOf(u, other, 2);
    await sleep(100);
    expect(await u.workflows.listRuns(own)).toHaveLength(0);
  });

  it("{{event.card.title}} is the title of the card", async () => {
    const u = await unit("card-title");
    const id = await on(
      u,
      notifyDoc({ kind: "task", event: "created" }, "{{event.card.title}}"),
      { projectId: u.projectId }
    );
    await u.tasks.create({ title: "Fix the roof", projectId: u.projectId });
    const runs = await runsOf(u, id, 1);
    expect(runs[0].output).toBe("Fix the roof");
    expect((runs[0].variables as any)?.event?.card?.title).toBe("Fix the roof");
  });

  it("bringing 50 tickets stops at the limit of the hour and says so", async () => {
    const u = await unit("card-limit");
    const id = await on(
      u,
      notifyDoc({ kind: "task", event: "created", source: "jira" }),
      { projectId: u.projectId, atOnce: 3, perHour: 20 }
    );
    for (let index = 0; index < 50; index += 1) {
      await u.tasks.create({
        title: `Ticket ${index}`,
        projectId: u.projectId,
        source: "jira",
        externalId: `JIRA-${index}`,
      });
    }
    const view = await waitFor(
      async () => u.triggers.view(id),
      (value) => value.paused !== undefined,
      5_000,
      10
    );
    expect(view.paused).toBe("Over the limit of 20 in one hour");
    expect(view.last?.outcome).toBe("skipped");
    expect(view.last?.why).toBe("Over the limit of 20 in one hour");
    const events = await u.triggers.events(id, { page: 1, limit: 100 });
    expect(events.total).toBe(21);
    expect((await u.workflows.listRuns(id)).length).toBeLessThanOrEqual(20);
  });
});
