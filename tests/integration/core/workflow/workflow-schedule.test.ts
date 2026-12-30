import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Adapter,
  ModelService,
  Repository,
  Service,
} from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import {
  ScheduleEditTool,
  ScheduleListTool,
  ScheduleViewTool,
} from "../../../../src/backend/core/schedule/tools";
import type {
  ScheduleTiming,
  ScheduleView,
} from "../../../../src/backend/core/schedule/types";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import "../../../../src/backend/core/interaction/PermissionPresetService";
import "../../../../src/backend/core/studio/AgentProfileService";
import "../../../../src/backend/core/workflow/WorkflowService";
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
import { WorkflowValidationError } from "../../../../src/backend/core/workflow/errors";
import { waitFor } from "../../../unit/core/tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const BASE_CLOCK = 1_800_000_000_000;
const MINUTE = 60_000;

const SERVICE_KEYS = [
  "harness-workflows",
  "harness-workflow-triggers",
  "harness-agent-profiles",
  "harness-cost",
  "harness-permissions",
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

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

function resetCaches(): void {
  const cache = registryCache();
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache?: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    if (key.startsWith("harness_")) delete repositories[key];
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

interface ScheduleUnit {
  alias: string;
  root: string;
  clock: { now: number };
  workflows: WorkflowService;
  triggers: WorkflowTriggerService;
  schedules: ScheduleService;
  sessions: SessionLogService;
  releaseSurface(): void;
  takeSurface(): void;
  stopTriggersOnly(): void;
  restartTriggers(options?: { surfaceFirst?: boolean; hold?: boolean }): void;
  addScheduler(): Promise<ScheduleService>;
  dispose(): Promise<void>;
}

async function bootUnit(
  prefix: string,
  options: { hold?: boolean } = {}
): Promise<ScheduleUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const root = mkdtempSync(join(tmpdir(), "harness-workflow-schedule-"));
  resetCaches();
  const clock = { now: BASE_CLOCK };
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "fs", alias, root, watch: false });
  const adapter = Adapter.get(alias);
  Adapter.setCurrent(alias);
  const workflows = Service.get<WorkflowService>("harness-workflows");
  const extra: ScheduleService[] = [];
  const schedules = new ScheduleService();
  let currentTriggers!: WorkflowTriggerService;
  const runDue = (input: {
    workflowId: string;
    scheduleId: string;
    occurrenceAt: number;
  }): Promise<void> => currentTriggers.due(input);
  schedules.initialize(
    { sessions },
    { alias, autoStart: false, now: () => clock.now }
  );
  const stopRunner = schedules.useWorkflows({ due: runDue });
  let stopTriggers = () => undefined;
  let releaseSurface = () => undefined;
  const startTriggers = (
    mode: { surfaceFirst?: boolean; hold?: boolean } = {}
  ): void => {
    const next = new WorkflowTriggerService();
    const deps = {
      workflows,
      schedules: () => schedules,
      now: () => clock.now,
    };
    if (mode.surfaceFirst) {
      releaseSurface = next.useSurface();
      stopTriggers = next.initialize(deps);
    } else {
      stopTriggers = next.initialize(deps);
      releaseSurface = mode.hold === false ? () => undefined : next.useSurface();
    }
    currentTriggers = next;
  };
  startTriggers({ hold: options.hold });
  return {
    alias,
    root,
    clock,
    workflows,
    get triggers(): WorkflowTriggerService {
      return currentTriggers;
    },
    schedules,
    sessions,
    releaseSurface(): void {
      releaseSurface();
    },
    takeSurface(): void {
      releaseSurface = currentTriggers.useSurface();
    },
    stopTriggersOnly(): void {
      releaseSurface();
      stopTriggers();
    },
    restartTriggers(mode: { surfaceFirst?: boolean; hold?: boolean } = {}): void {
      releaseSurface();
      stopTriggers();
      startTriggers(mode);
    },
    async addScheduler(): Promise<ScheduleService> {
      const second = new ScheduleService();
      second.initialize(
        { sessions },
        { alias, autoStart: false, now: () => clock.now }
      );
      second.useWorkflows({ due: runDue });
      extra.push(second);
      return second;
    },
    async dispose(): Promise<void> {
      for (const workflow of await workflows.list().catch(() => [])) {
        for (const run of await workflows.listRuns(workflow.id).catch(() => [])) {
          if (run.status === "running") {
            await workflows.waitForRun(run.id).catch(() => undefined);
          }
        }
      }
      releaseSurface();
      stopTriggers();
      stopRunner();
      for (const service of extra.reverse()) await service.dispose();
      await schedules.dispose();
      await (
        adapter as unknown as { shutdown?: () => Promise<void> }
      ).shutdown?.();
      Adapter.unregister(alias);
      rmSync(root, { recursive: true, force: true });
      resetCaches();
    },
  };
}

function notifyDoc(
  trigger?: WorkflowDocument["nodes"][number]["trigger"],
  message = "ran {{event.text}}"
): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger", ...(trigger ? { trigger } : {}) },
      { id: "notify", kind: "notify", message },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

function scheduleDoc(timing: ScheduleTiming): WorkflowDocument {
  return notifyDoc({ kind: "schedule", timing });
}

const units: ScheduleUnit[] = [];

async function unit(
  prefix: string,
  options: { hold?: boolean } = {}
): Promise<ScheduleUnit> {
  const booted = await bootUnit(prefix, options);
  units.push(booted);
  return booted;
}

afterEach(async () => {
  while (units.length) await units.pop()!.dispose();
});

async function createPublished(
  u: ScheduleUnit,
  document: WorkflowDocument,
  name = "By time"
): Promise<string> {
  const created = await u.workflows.create({ name, document });
  await u.workflows.publish(created.id);
  return created.id;
}

async function workflowSchedules(u: ScheduleUnit): Promise<ScheduleView[]> {
  return u.schedules.list({ workflows: true });
}

async function waitForFinished(
  u: ScheduleUnit,
  workflowId: string,
  count: number
): Promise<void> {
  await waitFor(
    async () => u.workflows.listRuns(workflowId),
    (list) =>
      list.length === count && list.every((run) => run.status !== "running"),
    15_000,
    20
  );
}

describe("workflow triggers by time", () => {
  it("starts once at its time", async () => {
    const u = await unit("schedule-once");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Start once"
    );
    await u.triggers.set(id, { on: true }, {});
    const view = await u.triggers.view(id);
    expect(view.on).toBe(true);
    expect(view.nextAt).toBe(at);

    const early = await u.schedules.deliverDue(at - 1, { await: true });
    expect(early.due).toBe(0);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);

    const second = await u.addScheduler();
    const [firstPass, secondPass] = await Promise.all([
      u.schedules.deliverDue(at, { await: true }),
      second.deliverDue(at, { await: true }),
    ]);
    expect(firstPass.delivered + secondPass.delivered).toBe(1);
    await waitForFinished(u, id, 1);
    const runs = await u.workflows.listRuns(id);
    expect(runs).toHaveLength(1);
    expect(runs[0].cause.kind).toBe("schedule");

    const events = await u.triggers.events(id, { page: 1, limit: 10 });
    expect(events.total).toBe(1);
    expect(events.rows[0].kind).toBe("schedule");
    expect(events.rows[0].eventId).toBe(
      `schedule:workflow-${id}:${at}`
    );
    expect(events.rows[0].text).toBe(
      `It is time: ${new Date(at).toISOString()}`
    );
    expect(events.rows[0].data).toEqual({ at: new Date(at).toISOString() });
  });

  it("starts once for what was missed", async () => {
    const u = await unit("schedule-missed");
    const startAt = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "every", everySeconds: 60, startAt }),
      "Missed times"
    );
    await u.triggers.set(id, { on: true }, {});

    const later = startAt + 3 * MINUTE;
    u.clock.now = later;
    const tick = await u.schedules.deliverDue(later, { await: true });
    expect(tick.delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);

    const events = await u.triggers.events(id, { page: 1, limit: 10 });
    expect(events.total).toBe(1);
    expect(events.rows[0].eventId).toBe(
      `schedule:workflow-${id}:${later}`
    );
    const row = await u.schedules.get(`workflow-${id}`);
    expect(row.lastOccurrenceAt).toBe(later);
    expect(row.nextRunAt).toBe(later + MINUTE);
    expect((await u.triggers.view(id)).nextAt).toBe(later + MINUTE);
  });

  it("the schedule follows the trigger", async () => {
    const u = await unit("schedule-follow");
    const startAt = u.clock.now + MINUTE;
    const name = "Follow trigger";
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "every", everySeconds: 60, startAt }),
      name
    );
    expect(await workflowSchedules(u)).toHaveLength(0);

    await u.triggers.set(id, { on: true }, {});
    let rows = await workflowSchedules(u);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(`workflow-${id}`);
    expect(rows[0].status).toBe("active");
    expect(rows[0].title).toBe(name);
    expect(rows[0].prompt).toBe(name);

    await u.triggers.set(id, { on: false }, {});
    rows = await workflowSchedules(u);
    expect(rows[0].status).toBe("paused");

    await u.triggers.set(id, { on: true }, {});
    rows = await workflowSchedules(u);
    expect(rows[0].status).toBe("active");

    await u.workflows.update(id, { name: "Renamed trigger" });
    await u.workflows.publish(id);
    const renamed = await waitFor(
      async () => u.schedules.get(`workflow-${id}`),
      (row) => row.title === "Renamed trigger",
      5_000,
      10
    );
    expect(renamed.prompt).toBe("Renamed trigger");

    const nextStart = startAt + 2 * MINUTE;
    await u.workflows.update(id, {
      document: scheduleDoc({
        kind: "every",
        everySeconds: 120,
        startAt: nextStart,
      }),
    });
    await u.workflows.publish(id);
    await waitFor(
      async () => (await u.schedules.get(`workflow-${id}`)).timing,
      (timing) =>
        timing.kind === "every" && timing.everySeconds === 120,
      5_000,
      10
    );
    rows = await workflowSchedules(u);
    expect(rows[0].timing).toEqual({
      kind: "every",
      everySeconds: 120,
      startAt: nextStart,
    });
    expect(rows[0].status).toBe("active");

    await u.workflows.update(id, {
      document: {
        nodes: [
          {
            id: "trigger",
            kind: "trigger",
            trigger: {
              kind: "schedule",
              timing: { kind: "every", everySeconds: 120, startAt: nextStart },
            },
          },
          { id: "command", kind: "command", command: "echo", message: "cmd" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "command" },
          { from: "command", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    await u.workflows.publish(id);
    await waitFor(
      async () => (await u.schedules.get(`workflow-${id}`)).status,
      (status) => status === "paused",
      5_000,
      10
    );

    await u.workflows.remove(id);
    await waitFor(
      async () => (await workflowSchedules(u)).length,
      (count) => count === 0,
      5_000,
      10
    );
    expect(await workflowSchedules(u)).toHaveLength(0);
  });

  it("a time that is not valid is a problem of the block", async () => {
    const u = await unit("schedule-invalid");
    const document = scheduleDoc({
      kind: "cron",
      expression: "99 * * * *",
      timeZone: "UTC",
    });
    const created = await u.workflows.create({
      name: "Bad time",
      document,
    });
    expect(created.valid).toBe(false);
    const issue = created.issues.find((entry) => entry.code === "trigger.timing");
    expect(issue).toBeDefined();
    expect(issue?.nodeId).toBe("trigger");
    await expect(u.workflows.publish(created.id)).rejects.toBeInstanceOf(
      WorkflowValidationError
    );
    expect(created.issues.map((entry) => entry.code)).not.toContain(
      "trigger.fields"
    );
  });

  it("the tools of schedules do not reach it", async () => {
    const u = await unit("schedule-tools");
    const at = u.clock.now + MINUTE;
    const workflowId = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Tool hidden"
    );
    await u.triggers.set(workflowId, { on: true }, {});
    const rowId = `workflow-${workflowId}`;
    const normal = await u.schedules.create({
      title: "Talk",
      prompt: "Say hi",
      timing: { kind: "at", at },
      target: { kind: "new_once" },
    });
    const context = {
      sessionId: "tool-session",
      workspaceRoot: "/tmp",
      workingDirectory: "/tmp",
    };

    const listTool = new ScheduleListTool(u.schedules);
    const listed = await listTool.execute({}, context);
    expect(listed.isError).toBeUndefined();
    const visible = (listed.meta?.schedules ?? []) as ScheduleView[];
    expect(visible.map((view) => view.id)).toEqual([normal.id]);
    const everything = await u.schedules.list({ workflows: true });
    expect(everything.map((view) => view.id).sort()).toEqual(
      [normal.id, rowId].sort()
    );

    const viewTool = new ScheduleViewTool(u.schedules);
    const viewed = await viewTool.execute({ schedule_id: rowId }, context);
    expect(viewed.isError).toBe(true);
    expect(viewed.error?.code).toBe("SCHEDULE_NOT_FOUND");

    const editTool = new ScheduleEditTool(u.schedules);
    const actions = [
      { action: "update", prompt: "changed" },
      { action: "pause" },
      { action: "resume" },
      { action: "delete" },
    ];
    for (const entry of actions) {
      const output = await editTool.execute(
        { schedule_id: rowId, ...entry },
        context
      );
      expect(output.isError).toBe(true);
      expect(output.error?.code).toBe("SCHEDULE_NOT_FOUND");
    }
    const row = await u.schedules.get(rowId);
    expect(row.status).toBe("active");
    expect(row.prompt).toBe("Tool hidden");
  });

  it("a time of one instant turns itself off, and a new time starts again", async () => {
    const u = await unit("schedule-instant");
    const at1 = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at: at1 }),
      "One instant"
    );
    await u.triggers.set(id, { on: true }, {});
    expect((await u.triggers.view(id)).nextAt).toBe(at1);

    u.clock.now = at1;
    const tick = await u.schedules.deliverDue(at1, { await: true });
    expect(tick.delivered).toBe(1);
    await waitForFinished(u, id, 1);
    const off = await waitFor(
      async () => u.triggers.view(id),
      (view) => view.on === false,
      10_000,
      20
    );
    expect(off.paused).toBeUndefined();
    expect((await u.schedules.get(`workflow-${id}`)).status).toBe("ended");
    expect(off.nextAt).toBeUndefined();

    const at2 = at1 + 2 * MINUTE;
    await u.workflows.update(id, {
      document: scheduleDoc({ kind: "at", at: at2 }),
    });
    await u.workflows.publish(id);
    await waitFor(
      async () => (await u.workflows.get(id)).publishedRevision,
      (revision) => revision === 2,
      5_000,
      10
    );
    expect((await u.schedules.get(`workflow-${id}`)).status).toBe("ended");

    await u.triggers.set(id, { on: true }, {});
    const on = await u.triggers.view(id);
    expect(on.on).toBe(true);
    expect(on.paused).toBeUndefined();
    expect(on.nextAt).toBe(at2);
    const row = await u.schedules.get(`workflow-${id}`);
    expect(row.status).toBe("active");
    expect(row.timing).toEqual({ kind: "at", at: at2 });

    u.clock.now = at2;
    expect((await u.schedules.deliverDue(at2, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 2);
  });

  it("a conversation schedule works as before beside it", async () => {
    const u = await unit("schedule-beside");
    const session = await u.sessions.createSession({ title: "Talk" });
    const at = u.clock.now + MINUTE;
    const conversation = await u.schedules.create({
      title: "Remind me",
      prompt: "Remember the milk",
      timing: { kind: "at", at },
      target: { kind: "session", sessionId: session.sessionId },
    });
    const workflowId = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Beside"
    );
    await u.triggers.set(workflowId, { on: true }, {});

    const listed = await u.schedules.list();
    expect(listed.map((view) => view.id)).toEqual([conversation.id]);
    const everything = await u.schedules.list({ workflows: true });
    expect(everything.map((view) => view.id).sort()).toEqual(
      [conversation.id, `workflow-${workflowId}`].sort()
    );

    u.clock.now = at;
    const tick = await u.schedules.deliverDue(at, { await: true });
    expect(tick.delivered).toBe(2);
    await waitForFinished(u, workflowId, 1);

    const messages = (await u.sessions.history(session.sessionId)).filter(
      (event) => event.type === "user/message"
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].payload?.["source"]).toMatchObject({
      kind: "schedule",
      scheduleId: conversation.id,
    });
    expect((await u.schedules.get(conversation.id)).status).toBe("ended");
    expect((await u.schedules.get(`workflow-${workflowId}`)).status).toBe(
      "ended"
    );
  });

  it("a trigger turned on while the plugin is off starts when the plugin is on again", async () => {
    const u = await unit("schedule-surface-on", { hold: false });
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Off then on"
    );
    await u.triggers.set(id, { on: true }, {});
    expect((await u.triggers.view(id)).nextAt).toBeUndefined();
    expect(await workflowSchedules(u)).toHaveLength(0);

    u.takeSurface();
    const rows = await waitFor(
      async () => workflowSchedules(u),
      (list) => list.length === 1,
      2_000,
      10
    );
    expect(rows[0].id).toBe(`workflow-${id}`);
    expect(rows[0].status).toBe("active");
    expect((await u.triggers.view(id)).nextAt).toBe(at);

    u.clock.now = at;
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);
  });

  it("a trigger stored while the plugin is off gets its schedule after a restart with the plugin on", async () => {
    const u = await unit("schedule-boot-order", { hold: false });
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Restart on"
    );
    await u.triggers.set(id, { on: true }, {});
    expect(await workflowSchedules(u)).toHaveLength(0);

    u.restartTriggers({ surfaceFirst: true });
    const rows = await waitFor(
      async () => workflowSchedules(u),
      (list) => list.length === 1,
      2_000,
      10
    );
    expect(rows[0].id).toBe(`workflow-${id}`);
    expect(rows[0].status).toBe("active");
    expect((await u.triggers.view(id)).nextAt).toBe(at);

    u.clock.now = at;
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);
  });

  it("an occurrence due while the plugin is off across a restart waits for the plugin", async () => {
    const u = await unit("schedule-boot-off");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Off at boot"
    );
    await u.triggers.set(id, { on: true }, {});
    expect((await u.schedules.get(`workflow-${id}`)).status).toBe("active");

    u.releaseSurface();
    u.restartTriggers({ hold: false });
    expect((await u.schedules.get(`workflow-${id}`)).status).toBe("active");

    u.clock.now = at;
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(0);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);
    expect((await u.schedules.get(`workflow-${id}`)).status).toBe("active");

    u.takeSurface();
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);
    await waitFor(
      async () => u.triggers.view(id),
      (view) => view.on === false,
      5_000,
      10
    );
  });

  it("an occurrence due while the plugin is off waits for the plugin", async () => {
    const u = await unit("schedule-surface-due");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Due while off"
    );
    await u.triggers.set(id, { on: true }, {});
    u.releaseSurface();
    const before = await u.schedules.get(`workflow-${id}`);

    u.clock.now = at;
    const missed = await u.schedules.deliverDue(at, { await: true });
    expect(missed.delivered).toBe(0);
    expect(missed.due).toBe(1);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);
    const waiting = await u.schedules.get(`workflow-${id}`);
    expect(waiting.status).toBe("active");
    expect(waiting.lastOccurrenceAt).toBeUndefined();
    expect(waiting.lastError).toBeUndefined();
    expect(waiting.revision).toBe(before.revision);
    expect((await u.triggers.view(id)).on).toBe(true);

    u.takeSurface();
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);
  });

  it("publishing while the plugin is off keeps the active row and runs the due time once after the plugin returns", async () => {
    const u = await unit("schedule-publish-off");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Publish off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.releaseSurface();
    await u.workflows.publish(id);
    await waitFor(
      async () => u.triggers.view(id),
      (view) => view.revision === 2,
      5_000,
      10
    );
    await u.triggers.set(id, { on: true }, {});
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.clock.now = at;
    const missed = await u.schedules.deliverDue(at, { await: true });
    expect(missed.delivered).toBe(0);
    expect(missed.due).toBe(1);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.takeSurface();
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);
    await waitFor(
      async () => u.triggers.view(id),
      (view) => view.on === false,
      5_000,
      10
    );
  });

  it("setting the trigger on again while the plugin is off keeps the active row and runs the due time once after the plugin returns", async () => {
    const u = await unit("schedule-set-off");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Set off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.releaseSurface();
    await u.triggers.set(id, { on: true }, {});
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.clock.now = at;
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(0);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);

    u.takeSurface();
    expect((await u.schedules.deliverDue(at, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
    expect(await u.workflows.listRuns(id)).toHaveLength(1);
    await waitFor(
      async () => u.triggers.view(id),
      (view) => view.on === false,
      5_000,
      10
    );
  });

  it("a new time published while the plugin is off is edited into the row when the plugin returns", async () => {
    const u = await unit("schedule-time-off");
    const at1 = u.clock.now + MINUTE;
    const at2 = at1 + 5 * MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at: at1 }),
      "New time off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    u.releaseSurface();

    await u.workflows.update(id, {
      document: scheduleDoc({ kind: "at", at: at2 }),
    });
    await u.workflows.publish(id);
    await waitFor(
      async () => u.workflows.get(id),
      (workflow) => workflow.publishedRevision === 2,
      5_000,
      10
    );
    await u.triggers.set(id, { on: true }, {});

    const during = await u.schedules.get(rowId);
    expect(during.status).toBe("active");
    expect(during.timing).toEqual({ kind: "at", at: at1 });

    u.clock.now = at1;
    expect((await u.schedules.deliverDue(at1, { await: true })).delivered).toBe(0);
    expect(await u.workflows.listRuns(id)).toHaveLength(0);

    u.takeSurface();
    const edited = await waitFor(
      async () => u.schedules.get(rowId),
      (row) => row.timing.kind === "at" && row.timing.at === at2,
      2_000,
      10
    );
    expect(edited.status).toBe("active");
    u.clock.now = at2;
    expect((await u.schedules.deliverDue(at2, { await: true })).delivered).toBe(1);
    await waitForFinished(u, id, 1);
  });

  it("a trigger turned off while the plugin is off still pauses its row", async () => {
    const u = await unit("schedule-off-off");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Off off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    u.releaseSurface();
    await u.triggers.set(id, { on: false }, {});
    expect((await u.schedules.get(rowId)).status).toBe("paused");
  });

  it("a limited-device publish while the plugin is off pauses its row", async () => {
    const u = await unit("schedule-paused-off");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Paused off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    u.releaseSurface();
    await u.workflows.publish(id, { limited: true });
    const paused = await waitFor(
      async () => u.triggers.view(id),
      (view) => view.paused !== undefined,
      5_000,
      10
    );
    expect(paused.on).toBe(true);
    await waitFor(
      async () => (await u.schedules.get(rowId)).status,
      (status) => status === "paused",
      2_000,
      10
    );
  });

  it("removing a workflow while the plugin is off deletes its schedule row", async () => {
    const u = await unit("schedule-remove-off");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Remove off"
    );
    await u.triggers.set(id, { on: true }, {});
    u.releaseSurface();
    await u.workflows.remove(id);
    await waitFor(
      async () => workflowSchedules(u),
      (list) => list.length === 0,
      5_000,
      10
    );
  });

  it("a restart with the plugin off deletes the row of a workflow that is gone", async () => {
    const u = await unit("schedule-init-gone");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Gone off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    u.stopTriggersOnly();
    await u.workflows.remove(id);
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.restartTriggers({ hold: false });
    await waitFor(
      async () => workflowSchedules(u),
      (list) => list.length === 0,
      2_000,
      10
    );
  });

  it("a restart with the plugin off pauses an active row whose trigger is off", async () => {
    const u = await unit("schedule-init-paused");
    const at = u.clock.now + MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at }),
      "Paused init"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    u.stopTriggersOnly();
    await u.triggers.set(id, { on: false }, {});
    await u.schedules.resume(rowId);
    expect((await u.schedules.get(rowId)).status).toBe("active");

    u.restartTriggers({ hold: false });
    await waitFor(
      async () => (await u.schedules.get(rowId)).status,
      (status) => status === "paused",
      2_000,
      10
    );
  });

  it("a publish while the triggers are stopped is applied after a restart with the plugin off", async () => {
    const u = await unit("schedule-reconcile-off");
    const at1 = u.clock.now + MINUTE;
    const at2 = at1 + 5 * MINUTE;
    const id = await createPublished(
      u,
      scheduleDoc({ kind: "at", at: at1 }),
      "Reconcile off"
    );
    const rowId = `workflow-${id}`;
    await u.triggers.set(id, { on: true }, {});
    u.stopTriggersOnly();
    await u.workflows.update(id, {
      document: scheduleDoc({ kind: "at", at: at2 }),
    });
    await u.workflows.publish(id);

    u.restartTriggers({ hold: false });
    await waitFor(
      async () => u.triggers.view(id),
      (view) => view.revision === 2,
      5_000,
      10
    );
    await u.triggers.set(id, { on: true }, {});
    const during = await u.schedules.get(rowId);
    expect(during.status).toBe("active");
    expect(during.timing).toEqual({ kind: "at", at: at1 });

    u.takeSurface();
    await waitFor(
      async () => u.schedules.get(rowId),
      (row) => row.timing.kind === "at" && row.timing.at === at2,
      2_000,
      10
    );
  });
});
