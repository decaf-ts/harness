/**
 * @module harness/tests/integration/server/auto-archive.test
 * @summary The conversations nobody used are archived by the server, over the file adapter: what is old, what is never
 * touched, the setting read at each check, a restored one, the timer and its one owner for each data root.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, Service, type Repo } from "@decaf-ts/core";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { SessionAutoArchiveService } from "../../../src/backend/core/session/SessionAutoArchiveService";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { UpdateSourceService } from "../../../src/backend/core/updates/UpdateSourceService";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import { SchedulerLease } from "../../../src/backend/core/schedule/schedulerLease";
import { Session, SessionEvent } from "../../../src/shared/session/models";
import { SESSION_UPDATES } from "../../../src/shared/session/info";
import { updateTopic } from "../../../src/shared/updates";
import "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import type { WorkspaceSettingsService } from "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "auto-archive-token";
const DAY = 86_400_000;
const workRoot = mkdtempSync(join(tmpdir(), "harness-auto-archive-"));
const workspaceRoot = join(workRoot, "ws");
const data = join(workRoot, "data");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("harness server integration: auto-archive", () => {
  let server: HarnessServer;
  let baseUrl = "";
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };
  const call = <T>(method: string, path: string) => request<T>(`${baseUrl}${path}`, { method, headers });
  const auto = () => Service.get<SessionAutoArchiveService>("harness-session-auto-archive");
  const registry = () => Service.get<WorkspaceRegistry>("harness-workspace-registry");
  const settings = () => Service.get<WorkspaceSettingsService>("harness-workspace-settings");
  const updates = () => Service.get<UpdateSourceService>("harness-update-sources");
  const archived = async () => (await registry().archivedSessions()).sort();

  /** A conversation whose row, and whose last event when given, are some days old. */
  async function talk(sessionId: string, rowDays: number, eventDays?: number, more: Partial<Session> = {}): Promise<void> {
    const at = new Date(Date.now() - rowDays * DAY);
    await Repository.forModel<Session, Repo<Session>>(Session).create(
      new Session({ sessionId, title: sessionId, model: "mock-model", status: "active", createdAt: at, updatedAt: at, ...more })
    );
    if (eventDays === undefined) return;
    await Repository.forModel<SessionEvent, Repo<SessionEvent>>(SessionEvent).create(
      new SessionEvent({ id: `${sessionId}:0`, sessionId, seq: 0, type: "user/message", payload: { content: "x" }, ts: Date.now() - eventDays * DAY })
    );
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "auto-archive", root: data } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    await talk("old", 20, 20);
    await talk("old-empty", 30);
    await talk("new", 3, 3);
    // The row was last written 20 days ago, and there was a message yesterday.
    await talk("old-row-new-message", 20, 1);
    await talk("pinned", 20, 20);
    await talk("running", 20, 20);
    await talk("waiting", 20, 20);
    await talk("on-screen", 20, 20);
    await talk("helper", 20, 20, { origin: "subagent", parentSessionId: "new" });
    expect((await call("POST", "/workspaces/sessions/pinned/pin")).status).toBeLessThan(300);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
  });

  it("archives nothing while it is off, as it is at first", async () => {
    expect(await settings().autoArchivePolicy()).toEqual({ enabled: false, days: 14 });
    expect(await auto().archiveOld()).toEqual([]);
    expect(await archived()).toEqual([]);
  });

  it("archives what is older than the window, the oldest first, and never one that somebody uses", async () => {
    await settings().save({ autoArchive: true });
    const live = registry().liveState.bind(registry());
    vi.spyOn(registry(), "liveState").mockImplementation(async (id, ...args) => ({
      ...(await live(id, ...args)),
      ...(id === "running" ? { running: true } : {}),
      ...(id === "waiting" ? { waiting: true } : {}),
    }));
    updates().follow("page", [updateTopic(SESSION_UPDATES, "on-screen")]);
    const told: string[] = [];
    const stop = Service.get<any>("harness-event-bus").register("session/change", "parallel", async (change: any) => {
      told.push(`${change.type} ${change.sessionId}`);
    });
    expect(await auto().archiveOld()).toEqual(["old-empty", "old"]);
    expect(await archived()).toEqual(["old", "old-empty"]);
    await vi.waitFor(() => expect(told).toEqual(["removed old-empty", "removed old"]));
    expect((await registry().baseline()).pinnedSessionIds).toEqual(["pinned"]);
    stop();
  });

  it("follows the choice at the next check, with no restart", async () => {
    await settings().save({ archiveRetention: "60" });
    updates().leave("page");
    expect(await auto().archiveOld()).toEqual([]);
    await settings().save({ archiveRetention: "14" });
    expect(await auto().archiveOld()).toEqual(["on-screen"]);
  });

  it("leaves a restored conversation alone: restoring is using it", async () => {
    expect((await call("POST", "/workspaces/sessions/old/unarchive")).status).toBeLessThan(300);
    expect(await auto().archiveOld()).toEqual([]);
    const { updatedAt } = await Service.get<SessionLogService>("harness-sessions").getSession("old");
    expect(Date.now() - +new Date(updatedAt)).toBeLessThan(60_000);
  });

  it("leaves one restored or written to between the reading and its turn", async () => {
    await talk("raced-restore", 20, 20);
    await talk("raced-write", 20, 20);
    const idle = SessionLogService.prototype.idleSessions;
    vi.spyOn(SessionLogService.prototype, "idleSessions").mockImplementationOnce(async function (
      this: SessionLogService,
      before,
      ...args
    ) {
      const ids = await idle.call(this, before, ...args);
      await this.touchSession("raced-restore");
      await this.append("raced-write", "user/message", { content: "again" });
      return ids;
    });
    expect(await auto().archiveOld()).toEqual([]);
    expect(await archived()).toEqual(["old-empty", "on-screen"]);
  });

  it("waits for a check that is taking the lease and leaves no lease file", async () => {
    const acquire = SchedulerLease.prototype.acquire;
    let go!: () => void;
    const held = new Promise<void>((resolve) => (go = resolve));
    const spy = vi.spyOn(SchedulerLease.prototype, "acquire").mockImplementation(async function (this: SchedulerLease) {
      await held;
      return acquire.call(this);
    });
    const stop = auto().start({ directory: data, firstMs: 5, intervalMs: 20 });
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(stopped).toBe(false);
    } finally {
      go();
      await stopping;
      spy.mockRestore();
    }
    expect(readdirSync(data).filter((name) => name.startsWith("auto-archive-lease-"))).toEqual([]);
  });

  it("takes no lease file while the setting is off", async () => {
    await settings().save({ autoArchive: false });
    const policy = vi.spyOn(settings(), "autoArchivePolicy");
    const stop = auto().start({ directory: data, firstMs: 5, intervalMs: 20 });
    await vi.waitFor(() => expect(policy).toHaveBeenCalled());
    expect(readdirSync(data).filter((name) => name.startsWith("auto-archive-lease-"))).toEqual([]);
    await stop();
    policy.mockRestore();
    await settings().save({ autoArchive: true });
  });

  it("checks by itself, again after a failure, with one owner for the data root, until it stops", async () => {
    const check = vi.spyOn(auto(), "archiveOld").mockRejectedValueOnce(new Error("no disk")).mockResolvedValue([]);
    const stop = auto().start({ directory: data, firstMs: 5, intervalMs: 20 });
    await vi.waitFor(() => expect(check.mock.calls.length).toBeGreaterThan(2));
    expect(readdirSync(data).filter((name) => name.startsWith("auto-archive-lease-"))).toHaveLength(1);
    // Another server on the same data: it waits for the owner.
    const { SessionAutoArchiveService: Other } = await import("../../../src/backend/core/session/SessionAutoArchiveService");
    const other = Object.assign(Object.create(Other.prototype), auto(), {}) as SessionAutoArchiveService;
    const idle = vi.fn(async () => []);
    Object.assign(other, { archiveOld: idle });
    const stopOther = other.start({ directory: data, firstMs: 5, intervalMs: 20 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(idle).not.toHaveBeenCalled();
    await stop();
    const calls = check.mock.calls.length;
    await vi.waitFor(() => expect(idle).toHaveBeenCalled());
    expect(check.mock.calls.length).toBe(calls);
    await stopOther();
    expect(readdirSync(data).filter((name) => name.startsWith("auto-archive-lease-"))).toEqual([]);
  });
});
