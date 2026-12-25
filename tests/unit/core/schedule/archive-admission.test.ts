import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { registerScheduleArchiveAdmission } from "../../../../src/backend/core/schedule/archiveAdmission";
import type { ScheduleView } from "../../../../src/backend/core/schedule/types";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
  WorkspaceError,
  WorkspaceRegistry,
} from "../../../../src/backend/core/workspace";
import { removeDir, tempDir } from "../tools/support";

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);
const ONE_HOUR = 3_600_000;

function schedule(overrides: Partial<ScheduleView> & { id: string }): ScheduleView {
  return {
    revision: 1,
    title: overrides.id,
    prompt: "Do the thing",
    kind: "at",
    status: "active",
    active: true,
    timing: { kind: "at", at: NOW + ONE_HOUR },
    target: { kind: "session", sessionId: "session-a" },
    targetSessionId: "session-a",
    deliveredCount: 0,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe("schedules in session archive admission", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let schedules: ScheduleService;
  let registry: WorkspaceRegistry;
  let alias: string;
  const aliases: string[] = [];
  const dirs: string[] = [];

  beforeEach(async () => {
    alias = `harness-workspace-schedule-${randomUUID()}`;
    const sessionAlias = `${alias}-sessions`;
    const scheduleAlias = `${alias}-schedules`;
    const registryAlias = `${alias}-registry`;
    aliases.push(sessionAlias, scheduleAlias, registryAlias);
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias: sessionAlias });
    bus = new EventBus();
    bus.clear();
    schedules = new ScheduleService();
    schedules.initialize(
      { sessions },
      { adapter: "ram", alias: scheduleAlias, autoStart: false, now: () => NOW }
    );
    registerScheduleArchiveAdmission(bus, schedules);
    registry = new WorkspaceRegistry();
    await registry.initialize({ bus, sessions }, { adapter: "ram", alias: registryAlias });
  });

  afterEach(async () => {
    await registry.dispose();
    await schedules.dispose();
    bus.clear();
    while (dirs.length) await removeDir(dirs.pop()!);
    while (aliases.length) Adapter.unregister(aliases.pop()!);
  });

  it("reports active treating schedules, refuses the plain archive and deletes the rows on stop", async () => {
    const directory = await tempDir("harness-ws-schedule-archive-");
    dirs.push(directory);
    const workspaceId = (await registry.create({ path: directory, title: "Schedules" })).workspace.workspaceId;
    const session = (await sessions.createSession({ title: "With schedule" })).sessionId;
    const other = (await sessions.createSession({ title: "Other" })).sessionId;
    await registry.attachSession(workspaceId, session);

    const target = await schedules.create({
      title: "Nightly reminder",
      prompt: "Check the build",
      timing: { kind: "at", at: NOW + ONE_HOUR },
      target: { kind: "session", sessionId: session },
    });
    const otherTarget = await schedules.create({
      title: "Other reminder",
      prompt: "Check the other",
      timing: { kind: "at", at: NOW + ONE_HOUR },
      target: { kind: "session", sessionId: other },
    });
    const paused = await schedules.create({
      title: "Paused reminder",
      prompt: "Not active",
      timing: { kind: "at", at: NOW + ONE_HOUR },
      target: { kind: "session", sessionId: session },
    });
    await schedules.pause(paused.id);
    const fresh = await schedules.create({
      title: "Fresh conversation reminder",
      prompt: "New each time",
      timing: { kind: "at", at: NOW + ONE_HOUR },
      target: { kind: "new" },
    });

    const activity = await bus.dispatch<{
      sessionId: string;
      activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
    }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, { sessionId: session, activity: [] });
    expect(activity.activity).toEqual([
      { kind: "schedule", items: [{ id: target.id, label: "Nightly reminder" }] },
    ]);

    const refused = await registry.archiveSession(session).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(WorkspaceError);
    expect((refused as WorkspaceError).reason).toBe("WORKSPACE_SESSION_ACTIVE");
    expect((refused as WorkspaceError).code).toBe(409);
    expect((refused as WorkspaceError).activity).toEqual([
      { kind: "schedule", items: [{ id: target.id, label: "Nightly reminder" }] },
    ]);

    const archived = await registry.archiveSession(session, { stopActivity: true });
    expect(archived.archivedSessionIds).toContain(session);
    const remaining = (await schedules.list({ active: true })).map((row) => row.id);
    expect(remaining).toContain(otherTarget.id);
    expect(remaining).toContain(fresh.id);
    expect(remaining).not.toContain(target.id);
    expect(remaining).not.toContain(paused.id);
    await expect(schedules.get(target.id)).rejects.toMatchObject({ reason: "SCHEDULE_NOT_FOUND" });
  });

  it("keeps deleting the other schedules when one delete fails and logs the failing row", async () => {
    const rows = [
      schedule({ id: "schedule-1", title: "One" }),
      schedule({ id: "schedule-2", title: "Two" }),
      schedule({ id: "schedule-3", title: "New", target: { kind: "new" }, targetSessionId: "session-a" }),
      schedule({ id: "schedule-4", title: "Paused", status: "paused", active: false }),
    ];
    const fake = {
      list: vi.fn(async () => rows),
      delete: vi.fn(async (id: string) => {
        if (id === "schedule-1") throw new Error("delete refused");
      }),
    };
    const localBus = new EventBus();
    localBus.clear();
    const dispose = registerScheduleArchiveAdmission(localBus, fake);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const activity = await localBus.dispatch<{
        activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }>;
      }>(WORKSPACE_SESSION_ACTIVITY_CHANNEL, { sessionId: "session-a", activity: [] });
      expect(activity.activity).toEqual([
        {
          kind: "schedule",
          items: [
            { id: "schedule-1", label: "One" },
            { id: "schedule-2", label: "Two" },
          ],
        },
      ]);
      await localBus.dispatch(WORKSPACE_SESSION_STOP_CHANNEL, { sessionId: "session-a" });
      expect(fake.delete).toHaveBeenCalledWith("schedule-1");
      expect(fake.delete).toHaveBeenCalledWith("schedule-2");
      expect(fake.delete).not.toHaveBeenCalledWith("schedule-3");
      expect(fake.delete).not.toHaveBeenCalledWith("schedule-4");
      expect(
        warn.mock.calls.some((args) => args.map(String).join(" ").includes('deleting "schedule-1"'))
      ).toBe(true);
    } finally {
      warn.mockRestore();
      dispose();
      localBus.clear();
    }
  });
});
