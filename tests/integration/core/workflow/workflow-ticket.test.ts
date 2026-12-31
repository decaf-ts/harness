import "reflect-metadata";
import { Service, ModelService, Repository } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/board/BoardSyncService";
import "../../../../src/backend/core/credentials/secretStore";
import "../../../../src/backend/core/workflow/WorkflowService";
import "../../../../src/backend/core/workflow/WorkflowTriggerService";
import { registerCardEvents } from "../../../../src/backend/core/workflow/cardEvents";
import { registerTicketEvents } from "../../../../src/backend/core/workflow/ticketEvents";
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
import type { WorkflowTrigger } from "../../../../src/backend/core/workflow/triggers";
import { BoardSyncService } from "../../../../src/backend/core/board/BoardSyncService";
import type { BoardColumnService } from "../../../../src/backend/core/board/BoardColumnService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { ExternalTaskInput } from "../../../../src/backend/core/task/types";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { sleep, waitFor } from "../../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const MASTER_KEY_ENV = "HARNESS__SECRETS__KEY_SECRET";
const KEY = "jira-ticket-workflow-test-key";

const SERVICE_KEYS = [
  "harness-workflows",
  "harness-workflow-triggers",
  "harness-task-flow",
];

const MODELS = [
  Workflow,
  WorkflowVersion,
  WorkflowRun,
  WorkflowTriggerRow,
  WorkflowTriggerEvent,
];

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function resetWorkflowCaches(): void {
  const cache = (Injectables.getRegistry() as unknown as RegistryCache).cache;
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache?: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) delete repositories[key];
  for (const model of MODELS) {
    for (const name of [model.name, `${model.name}Service`]) {
      const entry = cache[Symbol.for(name)];
      if (entry) entry.instance = undefined;
    }
  }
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

interface TicketUnit {
  unit: ScopingUnit;
  workflows: WorkflowService;
  triggers: WorkflowTriggerService;
  sync: BoardSyncService;
  projectId: string;
  state: {
    items: ExternalTaskInput[];
    writeStatus: Array<{ externalId: string; to: string }>;
  };
  unregisterSource(): void;
  beginSync(): void;
  dispose(): Promise<void>;
}

const units: TicketUnit[] = [];

async function bootUnit(prefix: string): Promise<TicketUnit> {
  resetWorkflowCaches();
  const unit = await bootScopingUnit(prefix);
  const workspaceId = await unit.newWorkspace(`${prefix} workspace`);
  const project = await unit.projects.create({
    name: "Ticket project",
    key: "TKT",
    workspaceId,
  });
  const projectId = project.id;
  const workflows = Service.get<WorkflowService>("harness-workflows");
  const triggers = Service.get<WorkflowTriggerService>(
    "harness-workflow-triggers"
  );
  const sync = Service.get<BoardSyncService>("harness-board-sync");
  const columns = Service.get<BoardColumnService>("harness-board-columns");
  const flow = new TaskFlowService();
  const state = {
    items: [] as ExternalTaskInput[],
    writeStatus: [] as Array<{ externalId: string; to: string }>,
  };
  const stops: Array<() => void | Promise<void>> = [];
  let disposeSource: (() => void) | undefined = unit.sources.register({
    id: "jira",
    title: "Jira",
    provider: "jira",
    source: "jira",
    async intake() {
      return state.items;
    },
    async writeStatus(externalId: string, to: string) {
      state.writeStatus.push({ externalId, to });
      return { done: true };
    },
    knows(link: string) {
      return link.includes("/browse/");
    },
    async pick(links: readonly string[]) : Promise<
      Array<{ link: string; item?: ExternalTaskInput; why?: string }>
    > {
      return links.map((link) => ({
        link,
        item: {
          externalId: "J-9",
          title: "Brought",
          description: "Brought by address",
          externalStatus: "To Do",
          externalUrl: link,
        },
      }));
    },
  } as any);
  stops.push(() => {
    disposeSource?.();
    disposeSource = undefined;
  });
  stops.push(
    flow.initialize({
      tasks: unit.tasks,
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
      projects: unit.projects,
      now: () => Date.now(),
    })
  );
  stops.push(triggers.useSurface());
  stops.push(registerTicketEvents({ sync, triggers }));
  stops.push(
    registerCardEvents({
      tasks: unit.tasks,
      flow,
      columns,
      triggers,
    })
  );
  const u: TicketUnit = {
    unit,
    workflows,
    triggers,
    sync,
    projectId,
    state,
    unregisterSource(): void {
      disposeSource?.();
      disposeSource = undefined;
    },
    beginSync(): void {
      const release = sync.useSurface();
      const stop = sync.start();
      stops.push(() => release());
      stops.push(async () => {
        await stop();
      });
    },
    async dispose(): Promise<void> {
      for (const stop of stops.splice(0).reverse()) {
        await stop();
      }
      await unit.dispose();
      resetWorkflowCaches();
    },
  };
  return u;
}

async function unit(prefix: string): Promise<TicketUnit> {
  const booted = await bootUnit(prefix);
  units.push(booted);
  return booted;
}

beforeAll(() => {
  process.env[MASTER_KEY_ENV] = "test-only-ticket-workflow-master-key";
});

afterAll(() => {
  delete process.env[MASTER_KEY_ENV];
});

afterEach(async () => {
  while (units.length) await units.pop()!.dispose();
});

async function saveBinding(
  u: TicketUnit,
  config: Record<string, unknown> = {},
  enabled = true
) {
  return u.sync.save("jira", {
    projectId: u.projectId,
    enabled,
    config: {
      baseUrl: "https://jira.example",
      username: "bot",
      projectKeys: ["ABC"],
      everyMinutes: 1,
      ...config,
    },
    key: KEY,
  });
}

function notifyDoc(trigger: WorkflowTrigger): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger", trigger },
      { id: "notify", kind: "notify", message: "ran {{event.text}}" },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

async function on(
  u: TicketUnit,
  trigger: WorkflowTrigger,
  options: { projectId?: string; name?: string } = {}
): Promise<string> {
  const created = await u.workflows.create({
    name: options.name ?? "Ticket workflow",
    document: notifyDoc(trigger),
    projectId: options.projectId ?? u.projectId,
  });
  await u.workflows.publish(created.id);
  await u.triggers.set(created.id, { on: true }, {});
  return created.id;
}

async function runsOf(u: TicketUnit, workflowId: string, count: number) {
  return waitFor(
    async () => u.workflows.listRuns(workflowId),
    (list) =>
      list.length >= count && list.every((run) => run.status !== "running"),
    5_000,
    10
  );
}

describe("tickets that start the workflows that wait for them", () => {
  it("a new ticket and a moved one start it, the first reading does not", async () => {
    const u = await unit("ticket-first");
    await saveBinding(u);
    const fresh = await on(u, { kind: "ticket", source: "jira", event: "new" });
    const moved = await on(u, {
      kind: "ticket",
      source: "jira",
      event: "moved",
      status: "In Progress",
    });
    u.state.items = Array.from({ length: 5 }, (_, index) => ({
      externalId: `J-${index + 1}`,
      title: `Ticket ${index + 1}`,
      description: `Description ${index + 1}`,
      externalStatus: "To Do",
      externalUrl: `https://jira.example/browse/J-${index + 1}`,
      labels: index === 0 ? ["bug"] : [],
    }));
    await u.sync.sync("jira", { projectId: u.projectId });
    await sleep(150);
    expect(await u.workflows.listRuns(fresh)).toHaveLength(0);
    expect(await u.workflows.listRuns(moved)).toHaveLength(0);

    const byCard = await on(u, { kind: "task", event: "created" });
    u.state.items = [
      ...u.state.items,
      {
        externalId: "J-6",
        title: "New ticket",
        description: "x".repeat(5000),
        externalStatus: "To Do",
        externalUrl: "https://jira.example/browse/J-6",
        labels: ["urgent"],
      },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    const freshRuns = await runsOf(u, fresh, 1);
    const cardRuns = await runsOf(u, byCard, 1);
    const freshEvent = (freshRuns[0].variables as any)?.event;
    expect(freshEvent).toMatchObject({
      id: "ticket:jira:J-6:new",
      kind: "ticket",
      text: "Jira ticket J-6 is new",
      event: "new",
      source: "jira",
      status: "To Do",
      labels: ["urgent"],
      ticket: {
        id: "J-6",
        title: "New ticket",
        description: "x".repeat(4000),
        status: "To Do",
        url: "https://jira.example/browse/J-6",
        labels: ["urgent"],
      },
    });
    expect((cardRuns[0].variables as any)?.event?.card?.externalId).toBe("J-6");
    expect(await u.workflows.listRuns(fresh)).toHaveLength(1);
    expect(await u.workflows.listRuns(moved)).toHaveLength(0);

    u.state.items = u.state.items.map((item) =>
      item.externalId === "J-1"
        ? { ...item, externalStatus: "In Progress" }
        : item
    );
    await u.sync.sync("jira", { projectId: u.projectId });
    const movedRuns = await runsOf(u, moved, 1);
    const movedEvent = (movedRuns[0].variables as any)?.event;
    expect(movedEvent).toMatchObject({
      kind: "ticket",
      text: 'Jira ticket J-1 moved from "To Do" to "In Progress"',
      event: "moved",
      source: "jira",
      status: "In Progress",
      from: "To Do",
      labels: ["bug"],
      ticket: {
        id: "J-1",
        title: "Ticket 1",
        description: "Description 1",
        status: "In Progress",
        from: "To Do",
        url: "https://jira.example/browse/J-1",
        labels: ["bug"],
      },
    });
    expect(movedEvent.id).toMatch(/^ticket:jira:J-1:\d+$/);
    expect(await u.workflows.listRuns(fresh)).toHaveLength(1);
    expect(await u.workflows.listRuns(moved)).toHaveLength(1);
  });

  it("says when the source cannot tell", async () => {
    const u = await unit("ticket-note");
    const id = await on(u, { kind: "ticket", source: "jira", event: "new" });

    let view = await u.triggers.view(id);
    expect(view.on).toBe(true);
    expect(view.note).toBe("The source is not connected");

    await saveBinding(u, {}, false);
    view = await u.triggers.view(id);
    expect(view.on).toBe(true);
    expect(view.note).toBe("The source is not connected");

    await saveBinding(u, { direction: "push", everyMinutes: 1 }, true);
    view = await u.triggers.view(id);
    expect(view.note).toBe("The source is only written");

    await saveBinding(u, { direction: "pull", everyMinutes: 0 }, true);
    view = await u.triggers.view(id);
    expect(view.note).toBe("The source is read only when you ask");

    u.unregisterSource();
    view = await u.triggers.view(id);
    expect(view.on).toBe(true);
    expect(view.paused).toBeUndefined();
    expect(view.note).toBe("The source is turned off");
  });

  it("a status written by the system itself starts nothing", async () => {
    const u = await unit("ticket-system");
    await saveBinding(u, {
      direction: "both",
      everyMinutes: 0,
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "In Progress" }],
    });
    u.state.items = [
      {
        externalId: "J-1",
        title: "Ticket",
        externalStatus: "To Do",
        status: "todo",
      },
    ];
    const moved = await on(u, {
      kind: "ticket",
      source: "jira",
      event: "moved",
      status: "In Progress",
    });
    u.beginSync();
    await u.sync.sync("jira", { projectId: u.projectId });
    const card = (await u.unit.tasks.list({ source: "jira" }))[0];
    await u.unit.tasks.transition(card.id, "in_progress");
    await waitFor(
      async () => (await u.unit.tasks.get(card.id)).externalStatus,
      (value) => value === "In Progress",
      5_000,
      10
    );
    expect(u.state.writeStatus).toEqual([
      { externalId: "J-1", to: "In Progress" },
    ]);
    u.state.items = [{ ...u.state.items[0], externalStatus: "In Progress" }];
    await u.sync.sync("jira", { projectId: u.projectId });
    await sleep(150);
    expect(await u.workflows.listRuns(moved)).toHaveLength(0);
  });

  it("the status is compared with no difference of case", async () => {
    const u = await unit("ticket-case");
    await saveBinding(u);
    const moved = await on(u, {
      kind: "ticket",
      source: "jira",
      event: "moved",
      status: "In Progress",
    });
    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "To Do" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    expect(await u.workflows.listRuns(moved)).toHaveLength(0);

    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "in progress" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    const runs = await runsOf(u, moved, 1);
    expect((runs[0].variables as any)?.event).toMatchObject({
      event: "moved",
      from: "To Do",
      status: "in progress",
    });

    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "IN PROGRESS" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    await sleep(150);
    expect(await u.workflows.listRuns(moved)).toHaveLength(1);
  });

  it("a card given to the workflow does not start it", async () => {
    const u = await unit("ticket-own");
    await saveBinding(u);
    const own = await on(u, {
      kind: "ticket",
      source: "jira",
      event: "moved",
      status: "In Progress",
    });
    const other = await on(
      u,
      {
        kind: "ticket",
        source: "jira",
        event: "moved",
        status: "In Progress",
      },
      { name: "Other ticket workflow" }
    );
    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "To Do" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    const card = (await u.unit.tasks.list({ source: "jira" }))[0];
    await u.unit.tasks.setRoute(card.id, { workflowId: own });
    expect((await u.unit.tasks.get(card.id)).workflowId).toBe(own);
    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "In Progress" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    await runsOf(u, other, 1);
    await sleep(150);
    expect(await u.workflows.listRuns(own)).toHaveLength(0);
    expect(await u.workflows.listRuns(other)).toHaveLength(1);
  });

  it("the same change read twice starts it once", async () => {
    const u = await unit("ticket-twice");
    await saveBinding(u);
    const moved = await on(u, {
      kind: "ticket",
      source: "jira",
      event: "moved",
      status: "In Progress",
    });
    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "To Do" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    expect(await u.workflows.listRuns(moved)).toHaveLength(0);

    u.state.items = [
      { externalId: "J-1", title: "Ticket", externalStatus: "In Progress" },
    ];
    await u.sync.sync("jira", { projectId: u.projectId });
    const runs = await runsOf(u, moved, 1);
    const eventId = (runs[0].variables as any)?.event?.id;
    await u.sync.sync("jira", { projectId: u.projectId });
    await sleep(150);
    const after = await u.workflows.listRuns(moved);
    expect(after).toHaveLength(1);
    expect((after[0].variables as any)?.event?.id).toBe(eventId);
  });

  it("a ticket brought by address is new", async () => {
    const u = await unit("ticket-links");
    await saveBinding(u);
    const fresh = await on(u, { kind: "ticket", source: "jira", event: "new" });
    const brought = await u.sync.links({
      links: ["https://jira.example/browse/J-9"],
      projectId: u.projectId,
    });
    expect(brought.imported).toHaveLength(1);
    const runs = await runsOf(u, fresh, 1);
    const event = (runs[0].variables as any)?.event;
    expect(event).toMatchObject({
      id: "ticket:jira:J-9:new",
      text: "Jira ticket J-9 is new",
      event: "new",
      source: "jira",
      ticket: {
        id: "J-9",
        title: "Brought",
        description: "Brought by address",
        status: "To Do",
        url: "https://jira.example/browse/J-9",
        labels: [],
      },
    });
  });
});
