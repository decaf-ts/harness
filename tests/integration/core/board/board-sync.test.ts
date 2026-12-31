/**
 * @module harness/tests/integration/core/board/board-sync
 * @summary Settings of the board sources on the real scoping engine: save in the
 * vault, forget keeping the cards, a failed save keeping `enabled`, and the
 * full GitHub external id of an old card.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { Service } from "@decaf-ts/core";
import "../../../../src/backend/core/board/BoardSyncService";
import "../../../../src/backend/core/credentials/secretStore";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { BoardSyncService } from "../../../../src/backend/core/board/BoardSyncService";
import {
  readSourceConfig,
  sourceConfigOf,
} from "../../../../src/backend/core/board/sources";
import type { BoardIntakeScope } from "../../../../src/backend/core/board/types";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import "../../../../src/backend/core/task/TaskFlowService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import { SchedulerLease } from "../../../../src/backend/core/schedule/schedulerLease";
import { BoardSourceError } from "../../../../src/backend/core/task/errors";
import type { ExternalTaskInput } from "../../../../src/backend/core/task/types";
import {
  GitlabBoardSourceProvider,
  type GitlabListClient,
} from "../../../../plugins/board-gitlab/src/provider";
import {
  LinearBoardSourceProvider,
  type LinearClient,
} from "../../../../plugins/board-linear/src/provider";
import {
  ZendeskBoardSourceProvider,
  type ZendeskListClient,
} from "../../../../plugins/board-zendesk/src/provider";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const MASTER_KEY_ENV = "HARNESS__SECRETS__KEY_SECRET";
const KEY = "jira-board-test-key-12345";

function nameOf(source: string, bindingId: string): string {
  const digest = createHash("sha256")
    .update(bindingId)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
  return `${source.toUpperCase()}_BOARD_${digest}`;
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("BoardSyncService over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let sync: BoardSyncService;
  let vault: HarnessSecretStore;
  const stops: Array<() => void> = [];

  beforeAll(() => {
    process.env[MASTER_KEY_ENV] = "test-only-board-sync-master-key";
  });

  afterAll(() => {
    delete process.env[MASTER_KEY_ENV];
  });

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-sync");
    sync = Service.get<BoardSyncService>("harness-board-sync");
    vault = Service.get<HarnessSecretStore>("harness-secret-store");
  });

  afterEach(async () => {
    for (const stop of stops.splice(0).reverse()) stop();
    await unit.dispose();
  });

  function registerJira(
    check?: (scope?: BoardIntakeScope) => Promise<void>
  ): { checks: Array<BoardIntakeScope | undefined> } {
    const checks: Array<BoardIntakeScope | undefined> = [];
    const dispose = unit.sources.register({
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return [];
      },
      async check(scope?: BoardIntakeScope) {
        checks.push(scope);
        if (check) await check(scope);
      },
    });
    stops.push(dispose);
    return { checks };
  }

  it("the test of a source creates nothing", async () => {
    const { checks } = registerJira();

    expect(await sync.test("jira", {})).toEqual({
      ok: false,
      why: "Give the address and the key first",
    });
    expect(checks).toHaveLength(0);

    const saved = await sync.save("jira", {
      enabled: true,
      config: {
        baseUrl: "https://jira.example",
        username: "bot",
        projectKeys: ["ABC"],
      },
      key: KEY,
    });
    expect(saved.binding).toBeDefined();
    const bindingId = saved.binding!.id;
    expect(saved.binding).toMatchObject({
      enabled: true,
      keySaved: true,
      config: {
        baseUrl: "https://jira.example",
        username: "bot",
        projectKeys: ["ABC"],
        everyMinutes: 0,
        direction: "pull",
        createTasks: true,
        state: "all",
        statusMap: [],
        fieldMap: {},
        writeStatus: false,
        statusBack: [],
        writeEvidence: false,
      },
    });
    const name = nameOf("jira", bindingId);
    expect(await vault.exists(name)).toBe(true);
    expect(await vault.retrieve(name)).toBe(KEY);
    expect(JSON.stringify(saved)).not.toContain(KEY);

    const integrationsBefore = (await unit.integrations.list("organization", undefined)).length;
    const credentialsBefore = (await unit.credentials.list("organization", undefined)).length;
    const tasksBefore = (await unit.tasks.list({})).length;

    expect(await sync.test("jira", {})).toEqual({ ok: true });
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      integration: { binding: { id: bindingId }, effectiveScope: "organization" },
      credential: { binding: { secretRef: `secretRef:${name}` } },
      config: { baseUrl: "https://jira.example" },
    });
    expect(JSON.stringify(checks[0])).not.toContain(KEY);

    expect((await unit.integrations.list("organization", undefined)).length).toBe(integrationsBefore);
    expect((await unit.credentials.list("organization", undefined)).length).toBe(credentialsBefore);
    expect((await unit.tasks.list({})).length).toBe(tasksBefore);
  });

  it("forgetting a source keeps the cards", async () => {
    registerJira();
    const card = await unit.tasks.create({
      title: "Imported card",
      source: "jira",
      externalId: "ABC-1",
    });
    const saved = await sync.save("jira", {
      enabled: true,
      config: { baseUrl: "https://jira.example", projectKeys: ["ABC"] },
      key: KEY,
    });
    const name = nameOf("jira", saved.binding!.id);

    expect(await sync.forget("jira", {})).toEqual({ removed: true });
    expect(await vault.exists(name)).toBe(false);
    expect(await unit.integrations.list("organization", undefined)).toEqual([]);
    expect(await unit.credentials.list("organization", undefined)).toEqual([]);

    const cards = await unit.tasks.list({ source: "jira" });
    expect(cards.map((task) => task.id)).toEqual([card.id]);
    expect(cards[0].title).toBe("Imported card");
    expect(await sync.forget("jira", {})).toEqual({ removed: false });
  });

  it("a failure in the middle of a save leaves it as it was", async () => {
    registerJira();
    const saved = await sync.save("jira", {
      enabled: false,
      config: { baseUrl: "https://jira.example", projectKeys: ["ABC"] },
      key: KEY,
    });
    const name = nameOf("jira", saved.binding!.id);
    const before = await sync.settings({});

    const error = await rejection(
      sync.save("jira", {
        enabled: true,
        config: { jql: "Bearer not-allowed-here" },
      })
    );
    expect(error).toBeInstanceOf(BoardSourceError);
    expect((error as BoardSourceError).code).toBe(400);

    const after = await sync.settings({});
    expect(after).toEqual(before);
    expect(after.find((line) => line.sourceId === "jira")?.binding).toMatchObject({
      enabled: false,
      keySaved: true,
      config: { baseUrl: "https://jira.example", projectKeys: ["ABC"] },
    });
    expect(await vault.retrieve(name)).toBe(KEY);
  });

  it("refuses a field of another source and limits labels and project path", () => {
    const fields = [
      [{ owner: "acme" }, "jira", /config field "owner" is not a known field/],
      [{ projectPath: "group/app" }, "github", /config field "projectPath" is not a known field/],
      [{ labels: ["bug"] }, "jira", /config field "labels" is not a known field/],
      [{ fieldMap: {} }, "gitlab", /config field "fieldMap" is not a known field/],
    ] as const;
    for (const [value, sourceId, expected] of fields) {
      let error: unknown;
      try {
        readSourceConfig(value, sourceId);
      } catch (caught: unknown) {
        error = caught;
      }
      expect(error, `${JSON.stringify(value)} on ${sourceId}`).toBeInstanceOf(BoardSourceError);
      expect((error as BoardSourceError).code).toBe(400);
      expect((error as BoardSourceError).message).toMatch(expected);
    }

    const badLabels = [
      [Array.from({ length: 11 }, (_, index) => `label-${index}`), /at most 10 names/],
      [["a".repeat(101)], /at most 100 characters/],
      [["bug,urgent"], /must not contain commas/],
      [[42], /must contain strings/],
    ] as const;
    for (const [labels, expected] of badLabels) {
      let error: unknown;
      try {
        readSourceConfig({ labels }, "github");
      } catch (caught: unknown) {
        error = caught;
      }
      expect(error, JSON.stringify(labels)).toBeInstanceOf(BoardSourceError);
      expect((error as BoardSourceError).message).toMatch(expected);
    }

    for (const projectPath of ["group /app", "group//app", "a".repeat(201)]) {
      let error: unknown;
      try {
        readSourceConfig({ projectPath }, "gitlab");
      } catch (caught: unknown) {
        error = caught;
      }
      expect(error, projectPath).toBeInstanceOf(BoardSourceError);
      expect((error as BoardSourceError).message).toMatch(/projectPath/);
    }

    let networkError: unknown;
    try {
      readSourceConfig({ network: "yes" }, "gitlab");
    } catch (caught: unknown) {
      networkError = caught;
    }
    expect(networkError).toBeInstanceOf(BoardSourceError);
    expect((networkError as BoardSourceError).message).toMatch(/must be true or false/);
    const defaults = readSourceConfig({}, "gitlab");
    expect(defaults.labels).toEqual([]);
    expect(defaults.network).toBe(false);
    const stored = sourceConfigOf({ owner: "acme", projectPath: "leak/app" }, "github");
    expect(stored.owner).toBe("acme");
    expect("projectPath" in stored).toBe(false);
  });

  it("an old card of GitHub gets its full id and stays one", async () => {
    const dispose = unit.sources.register({
      id: "github",
      title: "GitHub",
      provider: "github",
      source: "github",
      async intake() {
        return [
          {
            externalId: "acme/widgets#7",
            title: "Issue 7",
            externalUrl: "https://github.com/acme/widgets/issues/7",
          },
        ];
      },
    });
    stops.push(dispose);
    const old = await unit.tasks.create({
      title: "Old title",
      source: "github",
      externalId: "7",
      externalUrl: "https://github.com/acme/widgets/issues/7",
    });

    const first = await unit.board.intake("github");
    expect(first.imported).toHaveLength(1);
    const cards = await unit.tasks.list({ source: "github" });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: old.id,
      externalId: "acme/widgets#7",
      title: "Issue 7",
    });

    const second = await unit.board.intake("github");
    expect(second.imported).toHaveLength(1);
    const again = await unit.tasks.list({ source: "github" });
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({
      id: old.id,
      externalId: "acme/widgets#7",
    });
  });

  it("answers a source that is off separately from one that cannot be tested", async () => {
    await sync.save("jira", {
      enabled: true,
      config: { baseUrl: "https://jira.example" },
      key: KEY,
    });
    expect(await sync.test("jira", {})).toEqual({
      ok: false,
      why: "The source plugin is off",
    });
    const dispose = unit.sources.register({
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return [];
      },
    });
    stops.push(dispose);
    expect(await sync.test("jira", {})).toEqual({
      ok: false,
      why: "This source cannot be tested",
    });
  });
});

class TestRuns {
  started: Array<{ runId: string; request: Record<string, unknown> }> = [];
  views = new Map<string, Record<string, unknown>>();
  counter = 0;
  wider = false;

  async start(request: Record<string, any>) {
    if (this.wider && request.approve) await request.approve();
    const runId = `run-${++this.counter}`;
    this.started.push({ runId, request });
    const view = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 1,
        maxChildren: 1,
        maxSteps: 1,
        maxTokens: 100,
        maxOutputTokensPerCall: 100,
      },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...(request.taskId ? { taskId: request.taskId } : {}),
      turn: 1,
    };
    this.views.set(runId, view);
    return view;
  }

  async continueRun() {
    throw new Error("No continue is expected in this test");
  }

  async cancel(runId: string) {
    this.views.delete(runId);
    return { runId, cancelled: true };
  }

  async get(runId: string) {
    return this.views.get(runId);
  }

  onRunEnd() {
    return () => undefined;
  }
}

function ticketId(source: string, externalId: string): string {
  const digest = createHash("sha256")
    .update(`${source}:${externalId}`)
    .digest("hex")
    .slice(0, 32);
  return `ticket-${digest}`;
}

describe("BoardSyncService readings over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let sync: BoardSyncService;
  let profiles: AgentProfileService;
  let runs: TestRuns;
  let flow: TaskFlowService;
  const stops: Array<() => void> = [];

  beforeAll(() => {
    process.env[MASTER_KEY_ENV] = "test-only-board-sync-master-key";
  });

  afterAll(() => {
    delete process.env[MASTER_KEY_ENV];
  });

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-sync-read");
    sync = Service.get<BoardSyncService>("harness-board-sync");
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    runs = new TestRuns();
    flow = Service.get<TaskFlowService>("harness-task-flow");
    stops.push(
      flow.initialize({
        tasks: unit.tasks,
        runs: runs as any,
        profiles: profiles as any,
        sessions: { isClosing: () => false } as any,
        projects: unit.projects,
      })
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    for (const stop of stops.splice(0).reverse()) stop();
    await unit.dispose();
  });

  function register(
    id: string,
    intake: () => Promise<ExternalTaskInput[]> | ExternalTaskInput[],
    extra: Record<string, unknown> = {}
  ): { calls: () => number } {
    let count = 0;
    const dispose = unit.sources.register({
      id,
      title: id === "jira" ? "Jira" : "GitHub",
      provider: id,
      source: id as "jira" | "github",
      async intake() {
        count += 1;
        return await intake();
      },
      ...extra,
    } as any);
    stops.push(dispose);
    return { calls: () => count };
  }

  async function save(
    sourceId: string,
    config: Record<string, unknown>,
    scope: { projectId?: string } = {},
    enabled = true
  ) {
    return sync.save(sourceId, {
      ...scope,
      enabled,
      config,
      key: KEY,
    });
  }

  it("a new ticket enters by the mapping, else it is left out with the reason", async () => {
    register("jira", () => [
      {
        externalId: "J-1",
        title: "Mapped ticket",
        externalStatus: "To Do",
        labels: ["team"],
        status: "backlog",
      },
      {
        externalId: "J-2",
        title: "Odd ticket",
        externalStatus: "Waiting",
      },
    ]);
    await save("jira", {
      statusMap: [{ from: "To Do", columnId: "todo", action: "none" }],
    });

    const result = await sync.sync("jira", {});

    expect(result.imported).toHaveLength(1);
    expect(result.imported[0]).toMatchObject({
      id: ticketId("jira", "J-1"),
      source: "jira",
      externalId: "J-1",
      title: "Mapped ticket",
      status: "todo",
      columnId: "todo",
      labels: ["team"],
      externalStatus: "To Do",
    });
    expect(result.skipped).toBe(1);
    expect(result.refused).toEqual([
      { externalId: "J-2", why: 'No column for the status "Waiting"' },
    ]);
    const cards = await unit.tasks.list({ source: "jira" });
    expect(cards.map((card) => card.externalId)).toEqual(["J-1"]);
    const log = await sync.log("jira", { page: 1, limit: 50 });
    expect(log.rows.map((row) => row.outcome).sort()).toEqual([
      "created",
      "skipped",
    ]);
    expect(log.rows.find((row) => row.outcome === "skipped")?.text).toBe(
      'No column for the status "Waiting"'
    );
  });

  it("reads at its interval, by one server, and stops when it is off", async () => {
    const provider = register("jira", () => [
      { externalId: "J-1", title: "Ticket", externalStatus: "To Do" },
    ]);
    await save("jira", {
      everyMinutes: 1,
      statusMap: [{ from: "To Do", columnId: "todo", action: "none" }],
    });
    const root = await mkdtemp(join(tmpdir(), "harness-board-sync-timers-"));
    const adapter = new HarnessFilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      "board-sync-timers"
    );
    await adapter.initialize();
    Adapter.setCurrent(adapter.alias);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const flush = async (turns = 200): Promise<void> => {
      for (let turn = 0; turn < turns; turn += 1) {
        await vi.advanceTimersByTimeAsync(0);
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    };
    const armed = (service: BoardSyncService): number =>
      (service as unknown as { armed: Map<string, unknown> }).armed.size;
    const running = (service: BoardSyncService): number =>
      (service as unknown as { running: Set<unknown> }).running.size;
    const wait = async (
      check: () => boolean,
      turns = 5000
    ): Promise<void> => {
      for (let turn = 0; turn < turns && !check(); turn += 1) {
        await flush(1);
      }
    };
    const releaseSurface = sync.useSurface();
    const Original =
      (BoardSyncService as unknown as { __original?: typeof BoardSyncService })
        .__original ?? BoardSyncService;
    const second = new Original();
    const releaseSecond = second.useSurface();
    const stop = sync.start();
    const stopSecond = second.start();
    let releaseAgain: (() => void) | undefined;
    try {
      await wait(() => armed(sync) === 1 && armed(second) === 1);
      expect(armed(sync)).toBe(1);
      expect(armed(second)).toBe(1);
      await vi.advanceTimersByTimeAsync(60_000);
      await wait(
        () =>
          provider.calls() === 1 &&
          running(sync) === 0 &&
          running(second) === 0
      );
      expect(provider.calls()).toBe(1);
      const cards = await unit.tasks.list({ source: "jira" });
      expect(cards).toHaveLength(1);

      await stopSecond();
      releaseSecond();
      await flush(50);
      await vi.advanceTimersByTimeAsync(60_000);
      await wait(() => provider.calls() === 2 && running(sync) === 0);
      expect(provider.calls()).toBe(2);

      releaseSurface();
      await wait(() => armed(sync) === 0);
      await flush(100);
      await vi.advanceTimersByTimeAsync(60_000);
      await flush(100);
      expect(provider.calls()).toBe(2);

      releaseAgain = sync.useSurface();
      await wait(() => armed(sync) === 1);
      await vi.advanceTimersByTimeAsync(60_000);
      await wait(() => provider.calls() === 3 && running(sync) === 0);
      expect(provider.calls()).toBe(3);

      await save(
        "jira",
        {
          everyMinutes: 1,
          statusMap: [{ from: "To Do", columnId: "todo", action: "none" }],
        },
        {},
        false
      );
      await wait(() => armed(sync) === 0);
      await vi.advanceTimersByTimeAsync(180_000);
      await flush(100);
      expect(provider.calls()).toBe(3);
    } finally {
      releaseAgain?.();
      await stopSecond();
      await stop();
      releaseSecond();
      releaseSurface();
      await adapter.shutdown().catch(() => undefined);
      Adapter.unregister(adapter.alias);
      Adapter.setCurrent(unit.alias);
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps every binding armed when the surface is left and taken again at once", async () => {
    register("jira", () => []);
    register("github", () => []);
    await save("jira", { everyMinutes: 1 });
    await save("github", { everyMinutes: 1 });
    const root = await mkdtemp(join(tmpdir(), "harness-board-sync-off-on-"));
    const adapter = new HarnessFilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      "board-sync-off-on"
    );
    await adapter.initialize();
    Adapter.setCurrent(adapter.alias);
    const armed = (): number =>
      (sync as unknown as { armed: Map<string, unknown> }).armed.size;
    const releaseSurface = sync.useSurface();
    const stop = sync.start();
    let releaseAgain: (() => void) | undefined;
    const originalRelease = SchedulerLease.prototype.release;
    let openGate: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    let releases = 0;
    const spy = vi
      .spyOn(SchedulerLease.prototype, "release")
      .mockImplementation(async function (this: SchedulerLease): Promise<void> {
        releases += 1;
        await gate;
        return originalRelease.call(this);
      });
    try {
      for (let turn = 0; turn < 5000 && armed() < 2; turn += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      expect(armed()).toBe(2);
      releaseSurface();
      for (let turn = 0; turn < 5000 && releases === 0; turn += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      expect(releases).toBeGreaterThan(0);
      releaseAgain = sync.useSurface();
      for (let turn = 0; turn < 50; turn += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      openGate?.();
      for (let turn = 0; turn < 5000 && releases < 2; turn += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      for (let turn = 0; turn < 50; turn += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      expect(releases).toBeGreaterThanOrEqual(2);
      expect(armed()).toBe(2);
    } finally {
      openGate?.();
      spy.mockRestore();
      releaseAgain?.();
      await stop();
      releaseSurface();
      await adapter.shutdown().catch(() => undefined);
      Adapter.unregister(adapter.alias);
      Adapter.setCurrent(unit.alias);
      await rm(root, { recursive: true, force: true });
    }
  });

  it("two readings at once make one card and two repositories two", async () => {
    const items: ExternalTaskInput[] = [
      { externalId: "acme/a#1", title: "Issue one", externalStatus: "open" },
    ];
    register("github", async () => {
      await Promise.resolve();
      return items;
    });
    await save("github", {});

    const [first, second] = await Promise.all([
      sync.sync("github", {}),
      sync.sync("github", {}),
    ]);
    expect(first.imported).toHaveLength(1);
    expect(second.imported).toHaveLength(1);
    expect(first.imported[0].id).toBe(second.imported[0].id);
    expect(await unit.tasks.list({ source: "github" })).toHaveLength(1);

    items.push({
      externalId: "acme/b#1",
      title: "Issue one of another repository",
      externalStatus: "open",
    });
    await sync.sync("github", {});
    const cards = await unit.tasks.list({ source: "github" });
    expect(cards.map((card) => card.externalId).sort()).toEqual([
      "acme/a#1",
      "acme/b#1",
    ]);
  });

  it("only the first reading is said to be the first", async () => {
    let items: ExternalTaskInput[] = [
      { externalId: "J-1", title: "One", externalStatus: "To Do" },
      { externalId: "J-2", title: "Two", externalStatus: "To Do" },
    ];
    register("jira", () => items, {
      knows: (link: string) => link.includes("/browse/"),
      pick: async (links: readonly string[]) =>
        links.map((link) => ({
          link,
          item: {
            externalId: "J-3",
            title: "Brought",
            externalStatus: "To Do",
          },
        })),
    });
    await save("jira", {});
    const events: Array<Record<string, unknown>> = [];
    const stop = sync.onTicket((event) => events.push({ ...event }));
    try {
      await sync.sync("jira", {});
      expect(events.map((event) => [event.type, event.first])).toEqual([
        ["new", true],
        ["new", true],
      ]);
      events.splice(0);

      items = [
        { externalId: "J-1", title: "One", externalStatus: "In Progress" },
        { externalId: "J-2", title: "Two", externalStatus: "To Do" },
      ];
      await sync.sync("jira", {});
      expect(events.map((event) => [event.type, event.first])).toEqual([
        ["moved", false],
      ]);
      events.splice(0);

      items = [
        ...items,
        { externalId: "J-4", title: "New after", externalStatus: "To Do" },
      ];
      await sync.sync("jira", {});
      expect(events.map((event) => [event.type, event.first])).toEqual([
        ["new", false],
      ]);
      events.splice(0);

      await sync.links({ links: ["https://jira.example/browse/J-3"] });
      expect(events.map((event) => [event.type, event.first])).toEqual([
        ["new", false],
      ]);
    } finally {
      stop();
    }
  });

  it("a ticket that changed does only what was mapped", async () => {
    let items: ExternalTaskInput[] = [
      { externalId: "J-1", title: "Ticket", externalStatus: "To Do" },
    ];
    register("jira", () => items);
    await save("jira", {
      statusMap: [
        { from: "To Do", columnId: "todo", action: "none" },
        { from: "In Progress", columnId: "in_progress", action: "stop" },
      ],
    });
    await sync.sync("jira", {});
    const card = (await unit.tasks.list({ source: "jira" }))[0];
    const moved = await unit.tasks.update(card.id, { status: "in_progress" });
    expect(moved.status).toBe("in_progress");
    const events: Array<Record<string, unknown>> = [];
    const stopListening = sync.onTicket((event) => events.push(event));

    items = [
      { externalId: "J-1", title: "Ticket renamed", externalStatus: "In Progress" },
    ];
    const result = await sync.sync("jira", {});
    stopListening();

    expect(result.imported).toHaveLength(1);
    expect(result.imported[0].status).toBe("blocked");
    const stored = await unit.tasks.get(card.id);
    expect(stored.externalStatus).toBe("In Progress");
    expect(stored.title).toBe("Ticket renamed");
    expect(stored.status).toBe("blocked");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      sourceId: "jira",
      type: "moved",
      from: "To Do",
      to: "In Progress",
    });
    const log = await sync.log("jira", { page: 1, limit: 50 });
    expect(log.rows.find((row) => row.outcome === "updated")?.text).toBe(
      "J-1: To Do → In Progress"
    );
  });

  it("answers the card after a mapped action changed it", async () => {
    const card = await unit.tasks.create({
      title: "Done card",
      status: "done",
      source: "jira",
      externalId: "J-9",
      externalStatus: "To Do",
    });
    register("jira", () => [
      { externalId: "J-9", title: "Done card", externalStatus: "Done" },
    ]);
    await save("jira", {
      statusMap: [
        { from: "To Do", columnId: "todo", action: "none" },
        { from: "Done", columnId: "done", action: "archive" },
      ],
    });
    const result = await sync.sync("jira", {});
    expect(result.imported).toHaveLength(1);
    expect(result.imported[0].id).toBe(card.id);
    expect(result.imported[0].status).toBe("done");
    expect(result.imported[0].archivedAt).toBeDefined();
  });

  it("loads the log rows once for a reading of many skipped tickets", async () => {
    register("jira", () =>
      Array.from({ length: 8 }, (_, index) => ({
        externalId: `J-${index + 1}`,
        title: `Odd ${index + 1}`,
        externalStatus: "Waiting",
      }))
    );
    await save("jira", {
      statusMap: [{ from: "To Do", columnId: "todo", action: "none" }],
    });
    const internal = sync as unknown as {
      loadRowsOf: (...args: unknown[]) => Promise<unknown>;
    };
    const original = internal.loadRowsOf.bind(sync);
    let loads = 0;
    internal.loadRowsOf = (...args: unknown[]) => {
      loads += 1;
      return original(...args);
    };
    const result = await sync.sync("jira", {});
    expect(result.skipped).toBe(8);
    expect(loads).toBe(1);
  });

  it("GitLab is read and written as the others", async () => {
    const events: Array<{ iid: number; event: string }> = [];
    let state = "opened";
    const client: GitlabListClient = {
      async issuesPage() {
        return {
          last: true,
          issues: [
            {
              iid: 7,
              title: "GitLab issue",
              description: "from GitLab",
              state: "opened",
              web_url: "https://gitlab.example/group/app/-/issues/7",
              references: { full: "group/app#7" },
              labels: ["bug"],
              user_notes_count: 2,
              updated_at: "2026-12-29T12:00:00.000Z",
            },
          ],
        };
      },
      async issue() {
        return { iid: 7, state };
      },
      async setState(iid, event) {
        events.push({ iid, event });
        state = event === "close" ? "closed" : "opened";
      },
    };
    const provider = new GitlabBoardSourceProvider(client, {
      secretResolver: { async resolve() { return "gl-token"; } },
    });
    stops.push(unit.sources.register(provider));
    await save("gitlab", {
      baseUrl: "https://gitlab.example",
      projectPath: "group/app",
      statusMap: [{ from: "open", columnId: "todo", action: "none" }],
      direction: "both",
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "closed" }],
    });

    const result = await sync.sync("gitlab", {});
    expect(result.imported).toHaveLength(1);
    const card = result.imported[0];
    expect(card).toMatchObject({
      source: "gitlab",
      externalId: "group/app#7",
      title: "GitLab issue",
      status: "todo",
      externalStatus: "open",
      labels: ["bug"],
    });

    const agent = await profiles.create({
      name: "GitLab worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    await unit.tasks.setRoute(card.id, { agentProfileId: agent.id });
    const release = sync.useSurface();
    const stop = sync.start();
    try {
      await flow.move(card.id, "in_progress", {
        by: "person",
        column: {
          id: "in_progress",
          status: "in_progress",
          title: "In progress",
          origin: "core",
        },
      });
      for (let turn = 0; turn < 1000 && events.length === 0; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(events).toEqual([{ iid: 7, event: "close" }]);
      let rows: Awaited<ReturnType<typeof sync.log>>["rows"] = [];
      for (let turn = 0; turn < 1000; turn += 1) {
        rows = (
          await sync.log("gitlab", { page: 1, limit: 100 })
        ).rows.filter((row) => row.direction === "push");
        if (rows.some((row) => row.outcome === "written")) break;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(rows.map((row) => row.outcome)).toEqual(["written"]);
      expect((await unit.tasks.get(card.id)).externalStatus).toBe("closed");
    } finally {
      release();
      await stop();
    }
  });

  it("Linear is read and written as the others", async () => {
    const updates: Array<Record<string, unknown>> = [];
    const comments: Array<Record<string, unknown>> = [];
    let currentState = "In Progress";
    const client: LinearClient = {
      async request<T = unknown>(input: {
        query: string;
        variables?: Record<string, unknown>;
      }): Promise<{ data?: T; errors?: Array<{ message?: unknown }> }> {
        if (input.query.includes("teams(filter:")) {
          return {
            data: {
              viewer: { id: "u-1" },
              teams: { nodes: [{ key: "ENG" }] },
            } as T,
          };
        }
        if (input.query.includes("workflowStates")) {
          return {
            data: {
              workflowStates: {
                nodes: [
                  { id: "s-todo", name: "Todo" },
                  { id: "s-done", name: "Done" },
                ],
              },
            } as T,
          };
        }
        if (input.query.includes("issueUpdate")) {
          updates.push(input.variables ?? {});
          currentState = "Done";
          return { data: { issueUpdate: { success: true } } as T };
        }
        if (input.query.includes("issue(id: $identifier) { identifier state")) {
          return {
            data: {
              issue: { identifier: "ENG-7", state: { id: "x", name: currentState } },
            } as T,
          };
        }
        if (input.query.includes("IssueId")) {
          return { data: { issue: { id: "uuid-7" } } as T };
        }
        if (input.query.includes("commentCreate")) {
          comments.push(input.variables ?? {});
          return { data: { commentCreate: { success: true } } as T };
        }
        return {
          data: {
            issues: {
              nodes: [
                {
                  id: "uuid-7",
                  identifier: "ENG-7",
                  title: "Linear issue",
                  description: "from Linear",
                  url: "https://linear.app/acme/issue/ENG-7",
                  priority: 2,
                  updatedAt: "2026-12-29T12:00:00.000Z",
                  state: { name: "In Progress", type: "started" },
                  labels: { nodes: [{ name: "bug" }] },
                  cycle: { name: "Sprint 1", number: 1 },
                },
              ],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          } as T,
        };
      },
    };
    const provider = new LinearBoardSourceProvider(client, {
      secretResolver: { async resolve() { return "lin-key"; } },
    });
    stops.push(unit.sources.register(provider));
    await save("linear", {
      teamKeys: ["ENG"],
      statusMap: [{ from: "In Progress", columnId: "todo", action: "none" }],
      direction: "both",
      writeStatus: true,
      writeEvidence: true,
      statusBack: [{ columnId: "in_progress", to: "Done" }],
    });
    expect(await sync.test("linear", {})).toEqual({ ok: true });

    const result = await sync.sync("linear", {});
    expect(result.imported).toHaveLength(1);
    const card = result.imported[0];
    expect(card).toMatchObject({
      source: "linear",
      externalId: "ENG-7",
      title: "Linear issue",
      status: "todo",
      externalStatus: "In Progress",
      labels: ["bug", "sprint: Sprint 1"],
    });

    const agent = await profiles.create({
      name: "Linear worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    await unit.tasks.setRoute(card.id, { agentProfileId: agent.id });
    const release = sync.useSurface();
    const stop = sync.start();
    try {
      await flow.move(card.id, "in_progress", {
        by: "person",
        column: {
          id: "in_progress",
          status: "in_progress",
          title: "In progress",
          origin: "core",
        },
      });
      for (let turn = 0; turn < 1000 && updates.length === 0; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(updates).toEqual([{ identifier: "ENG-7", stateId: "s-done" }]);
      let rows: Awaited<ReturnType<typeof sync.log>>["rows"] = [];
      for (let turn = 0; turn < 1000; turn += 1) {
        rows = (
          await sync.log("linear", { page: 1, limit: 100 })
        ).rows.filter((row) => row.direction === "push");
        if (rows.some((row) => row.outcome === "written")) break;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(rows.map((row) => row.outcome)).toEqual(["written"]);
      expect((await unit.tasks.get(card.id)).externalStatus).toBe("Done");

      await unit.tasks.update(card.id, { status: "in_review" });
      await unit.tasks.settle(card.id, {
        waiting: { on: "person", who: "person", why: "Awaiting your review" },
      });
      for (let turn = 0; turn < 1000 && comments.length === 0; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(comments).toHaveLength(1);
      expect(comments[0].issueId).toBe("uuid-7");
      expect(String(comments[0].body)).toContain("Linear issue: ready for review");
      for (let turn = 0; turn < 1000; turn += 1) {
        rows = (
          await sync.log("linear", { page: 1, limit: 100 })
        ).rows.filter((row) => row.direction === "push");
        if (rows.some((row) => row.outcome === "written" && row.text === "result: in_review")) break;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(rows.map((row) => row.outcome)).toEqual(["written", "written"]);
      expect(rows.map((row) => row.text)).toContain("result: in_review");
    } finally {
      release();
      await stop();
    }
  });

  it("Zendesk is read and written as the others", async () => {
    const updates: Array<{ id: number; patch: Record<string, unknown> }> = [];
    let currentStatus = "open";
    const client: ZendeskListClient = {
      async me() {
        return { id: 7 };
      },
      async search() {
        return {
          nextPage: null,
          tickets: [
            {
              id: 21,
              subject: "Printer broken",
              description: "from Zendesk",
              status: "open",
              priority: "high",
              tags: ["office"],
              updated_at: "2026-12-29T12:00:00.000Z",
            },
          ],
        };
      },
      async ticket() {
        return { id: 21, status: currentStatus };
      },
      async updateTicket(id, patch) {
        updates.push({ id, patch });
        if (patch.status) currentStatus = patch.status;
      },
    };
    const provider = new ZendeskBoardSourceProvider(client, {
      secretResolver: { async resolve() { return "zd-key"; } },
    });
    stops.push(unit.sources.register(provider));
    await save("zendesk", {
      baseUrl: "https://orbit.zendesk.com",
      username: "mara@orbit.dev",
      statusMap: [{ from: "open", columnId: "todo", action: "none" }],
      direction: "both",
      writeStatus: true,
      writeEvidence: true,
      statusBack: [{ columnId: "in_progress", to: "pending" }],
    });
    expect(await sync.test("zendesk", {})).toEqual({ ok: true });

    const result = await sync.sync("zendesk", {});
    expect(result.imported).toHaveLength(1);
    const card = result.imported[0];
    expect(card).toMatchObject({
      source: "zendesk",
      externalId: "21",
      title: "Printer broken",
      status: "todo",
      externalStatus: "open",
      labels: ["office"],
    });

    const agent = await profiles.create({
      name: "Zendesk worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    await unit.tasks.setRoute(card.id, { agentProfileId: agent.id });
    const release = sync.useSurface();
    const stop = sync.start();
    try {
      await flow.move(card.id, "in_progress", {
        by: "person",
        column: {
          id: "in_progress",
          status: "in_progress",
          title: "In progress",
          origin: "core",
        },
      });
      for (let turn = 0; turn < 1000 && updates.length === 0; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(updates).toEqual([{ id: 21, patch: { status: "pending" } }]);
      let rows: Awaited<ReturnType<typeof sync.log>>["rows"] = [];
      for (let turn = 0; turn < 1000; turn += 1) {
        rows = (
          await sync.log("zendesk", { page: 1, limit: 100 })
        ).rows.filter((row) => row.direction === "push");
        if (rows.some((row) => row.outcome === "written")) break;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(rows.map((row) => row.outcome)).toEqual(["written"]);
      expect((await unit.tasks.get(card.id)).externalStatus).toBe("pending");

      await unit.tasks.update(card.id, { status: "in_review" });
      await unit.tasks.settle(card.id, {
        waiting: { on: "person", who: "person", why: "Awaiting your review" },
      });
      for (let turn = 0; turn < 1000 && updates.length < 2; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(updates).toHaveLength(2);
      const update = updates[1];
      expect(update.id).toBe(21);
      expect(update.patch).toEqual({
        comment: {
          body: expect.stringContaining("Printer broken: ready for review"),
          public: false,
        },
      });
      for (let turn = 0; turn < 1000; turn += 1) {
        rows = (
          await sync.log("zendesk", { page: 1, limit: 100 })
        ).rows.filter((row) => row.direction === "push");
        if (rows.some((row) => row.outcome === "written" && row.text === "result: in_review")) break;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(rows.map((row) => row.outcome)).toEqual(["written", "written"]);
      expect(rows.map((row) => row.text)).toContain("result: in_review");
    } finally {
      release();
      await stop();
    }
  });

  it("only the issues with the labels of the person are read", async () => {
    const asked: Array<string[] | undefined> = [];
    const client: GitlabListClient = {
      async issuesPage(input) {
        asked.push(input.labels);
        return {
          last: true,
          issues: [
            {
              iid: 1,
              title: "Has both",
              state: "opened",
              references: { full: "group/app#1" },
            },
            {
              iid: 2,
              title: "Has one",
              state: "opened",
              references: { full: "group/app#2" },
            },
          ],
        };
      },
    };
    const provider = new GitlabBoardSourceProvider(client, {
      secretResolver: { async resolve() { return "gl-token"; } },
    });
    stops.push(unit.sources.register(provider));
    await save("gitlab", {
      baseUrl: "https://gitlab.example",
      projectPath: "group/app",
      labels: ["bug", "urgent"],
      statusMap: [{ from: "open", columnId: "todo", action: "none" }],
    });

    const result = await sync.sync("gitlab", {});
    expect(asked).toEqual([["bug", "urgent"]]);
    expect(result.imported.map((card) => card.externalId)).toEqual([
      "group/app#1",
      "group/app#2",
    ]);
  });

  it("passes a non-text first argument of log to the logger", async () => {
    let outcome: unknown;
    try {
      outcome = (
        sync.log as unknown as (first: unknown, second: unknown) => unknown
      )(42, "message");
    } catch (error: unknown) {
      outcome = error;
    }
    if (outcome instanceof Promise) await outcome.catch(() => undefined);
    expect(outcome).not.toBeInstanceOf(Promise);
  });

  it("a start that is refused is a row that says why", async () => {
    const agent = await profiles.create({
      name: "Wide worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
      approvalMode: "full",
    });
    runs.wider = true;
    const items: ExternalTaskInput[] = [
      { externalId: "J-1", title: "Ticket", externalStatus: "In Progress" },
    ];
    register("jira", () => items);
    await save("jira", {
      statusMap: [
        { from: "To Do", columnId: "todo", action: "none" },
        { from: "In Progress", columnId: "in_progress", action: "run" },
      ],
    });
    await unit.tasks.create({
      title: "Ticket",
      source: "jira",
      externalId: "J-1",
      externalStatus: "To Do",
      agentProfileId: agent.id,
    });
    await sync.sync("jira", {});
    let log = await sync.log("jira", { page: 1, limit: 50 });
    const wide = log.rows.find((row) => row.outcome === "failed");
    expect(wide?.text).toContain("wider mode");

    const project = await unit.projects.create({ name: "Paused", key: "PSD" });
    const paused = await unit.tasks.create({
      title: "Paused card",
      source: "jira",
      externalId: "J-2",
      externalStatus: "To Do",
      projectId: project.id,
      agentProfileId: agent.id,
    });
    await unit.projects.pause(project.id, []);
    items.push({
      externalId: "J-2",
      title: "Paused card",
      externalStatus: "In Progress",
    });
    runs.wider = false;
    await sync.sync("jira", {});
    log = await sync.log("jira", { page: 1, limit: 50 });
    const stopped = log.rows.find(
      (row) => row.outcome === "failed" && row.externalId === "J-2"
    );
    expect(stopped?.text).toBe("The card did not start: its project is stopped");
    expect((await unit.tasks.get(paused.id)).status).toBe("todo");
  });

  it("the first status stored starts nothing", async () => {
    const agent = await profiles.create({
      name: "Worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const card = await unit.tasks.create({
      title: "Old card",
      source: "jira",
      externalId: "J-1",
      agentProfileId: agent.id,
    });
    register("jira", () => [
      { externalId: "J-1", title: "Old card", externalStatus: "In Progress" },
    ]);
    await save("jira", {
      statusMap: [
        { from: "In Progress", columnId: "in_progress", action: "run" },
      ],
    });
    await sync.sync("jira", {});

    expect((await unit.tasks.get(card.id)).externalStatus).toBe("In Progress");
    expect(runs.started).toHaveLength(0);
    const log = await sync.log("jira", { page: 1, limit: 50 });
    expect(log.rows.filter((row) => row.outcome === "failed")).toEqual([]);
  });

  it("labels and sprint enter in the card", async () => {
    register("jira", () => [
      {
        externalId: "J-1",
        title: "With labels",
        labels: ["bug", "sprint: Sprint 1"],
        status: "todo",
      },
    ]);
    const result = await sync.sync("jira", {});
    expect(result.imported[0].labels).toEqual(["bug", "sprint: Sprint 1"]);
  });

  it("addresses bring their tickets or the reason", async () => {
    register(
      "jira",
      () => [],
      {
        knows: (link: string) => link.includes("/browse/"),
        pick: async (links: readonly string[]) =>
          links.map((link) =>
            link.endsWith("J-1")
              ? {
                  link,
                  item: {
                    externalId: "J-1",
                    title: "Brought",
                    status: "todo",
                  },
                }
              : { link, why: "Not found in Jira" }
          ),
      }
    );

    const result = await sync.links({
      links: [
        "https://jira.example/browse/J-1",
        "https://jira.example/browse/J-9",
        "https://other.example/nothing",
      ],
    });
    expect(result.imported).toHaveLength(1);
    expect(result.imported[0]).toMatchObject({
      source: "jira",
      externalId: "J-1",
      title: "Brought",
    });
    expect(result.refused).toEqual([
      { link: "https://jira.example/browse/J-9", why: "Not found in Jira" },
      {
        link: "https://other.example/nothing",
        why: "No connected source knows this address",
      },
    ]);
    await expect(sync.links({ links: [] })).rejects.toMatchObject({ code: 400 });
    await expect(
      sync.links({ links: Array.from({ length: 21 }, (_, i) => `l${i}`) })
    ).rejects.toMatchObject({ code: 400 });
  });

  it("a source that fails changes nothing and is tried again", async () => {
    let failing = true;
    register("jira", () => {
      if (failing) throw new Error(`The source refused the connection ${KEY}`);
      return [{ externalId: "J-1", title: "Recovered", status: "todo" }];
    });
    await save("jira", {});

    const error = await rejection(sync.sync("jira", {}));
    expect(error).toBeInstanceOf(BoardSourceError);
    expect((error as BoardSourceError).code).toBe(502);
    expect((error as BoardSourceError).message).not.toContain(KEY);
    expect(await unit.tasks.list({ source: "jira" })).toHaveLength(0);
    const log = await sync.log("jira", { page: 1, limit: 50 });
    expect(log.rows[0]).toMatchObject({ outcome: "failed" });
    expect(log.rows[0].text).not.toContain(KEY);

    failing = false;
    const result = await sync.sync("jira", {});
    expect(result.imported).toHaveLength(1);
    expect(await unit.tasks.list({ source: "jira" })).toHaveLength(1);
  });

  it("the log says each thing once, by page, for 30 days", async () => {
    register("jira", () => [
      { externalId: "J-1", title: "Odd", externalStatus: "Waiting" },
    ]);
    await save("jira", {
      statusMap: [{ from: "To Do", columnId: "todo", action: "none" }],
    });

    await sync.sync("jira", {});
    await sync.sync("jira", {});
    let log = await sync.log("jira", { page: 1, limit: 50 });
    expect(log.total).toBe(1);
    expect(log.rows).toHaveLength(1);

    const page = await sync.log("jira", { page: 1, limit: 1 });
    expect(page.total).toBe(1);
    await expect(
      sync.log("jira", { page: 0, limit: 10 })
    ).rejects.toMatchObject({ code: 400 });
    await expect(
      sync.log("jira", { page: 1, limit: 500 })
    ).rejects.toMatchObject({ code: 400 });
    await expect(
      sync.log("ghost", { page: 1, limit: 10 })
    ).rejects.toMatchObject({ code: 404 });

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await sync.record({
      sourceId: "jira",
      direction: "pull",
      outcome: "skipped",
      text: "Old reason",
    });
    vi.setSystemTime(new Date("2026-02-05T00:00:00Z"));
    await sync.sync("jira", {});
    vi.useRealTimers();
    log = await sync.log("jira", { page: 1, limit: 50 });
    expect(log.rows.some((row) => row.text === "Old reason")).toBe(false);
    expect(log.total).toBe(1);
  });

  it("a column that is gone leaves the ticket out", async () => {
    register("jira", () => [
      { externalId: "J-1", title: "Orphan", externalStatus: "Doing" },
    ]);
    await save("jira", {
      statusMap: [
        { from: "Doing", columnId: "own:missing", action: "none" },
      ],
    });

    const result = await sync.sync("jira", {});
    expect(result.imported).toEqual([]);
    expect(result.skipped).toBe(1);
    expect(result.refused).toEqual([
      {
        externalId: "J-1",
        why: 'The column of "own:missing" does not exist',
      },
    ]);
    expect(await unit.tasks.list({ source: "jira" })).toEqual([]);
  });
});
