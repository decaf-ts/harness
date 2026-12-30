import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { registerJobArchiveAdmission } from "../../../../src/backend/core/tools/builtin/jobArchive";
import type { JobViewLike } from "../../../../src/backend/core/tools/builtin/job.service";
import {
  WORKSPACE_SESSION_ACTIVITY_CHANNEL,
  WORKSPACE_SESSION_STOP_CHANNEL,
  WorkspaceError,
  WorkspaceRegistry,
} from "../../../../src/backend/core/workspace";
import { removeDir, tempDir } from "../tools/support";

function job(overrides: Partial<JobViewLike> & { id: string }): JobViewLike {
  return {
    kind: "command",
    label: overrides.id,
    status: "running",
    startedAt: 1,
    output: { total: 0, earliest: 0 },
    ...overrides,
  };
}

describe("background jobs in session archive admission", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let registry: WorkspaceRegistry;
  let alias: string;
  const dirs: string[] = [];

  beforeEach(async () => {
    alias = `harness-workspace-jobs-${randomUUID()}`;
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    bus = new EventBus();
    bus.clear();
    registry = new WorkspaceRegistry();
    await registry.initialize({ bus, sessions }, { adapter: "ram", alias });
  });

  afterEach(async () => {
    await registry.dispose();
    bus.clear();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  it("reports owned running and stopping jobs, refuses the plain archive with them, and stops them with stopActivity", async () => {
    const directory = await tempDir("harness-ws-job-archive-");
    dirs.push(directory);
    const workspaceId = (await registry.create({ path: directory, title: "Jobs" })).workspace.workspaceId;
    const session = (await sessions.createSession({ title: "With jobs" })).sessionId;
    const other = (await sessions.createSession({ title: "Other" })).sessionId;
    await registry.attachSession(workspaceId, session);

    const ownedRunning = job({ id: "job-1", label: "Build", owner: session });
    const ownedStopping = job({ id: "job-2", label: "Watch", owner: session, status: "stopping" });
    const ownedFinished = job({ id: "job-3", label: "Done", owner: session, status: "completed" });
    const foreignRunning = job({ id: "job-4", label: "Other", owner: other });
    const unowned = job({ id: "job-5", label: "Unowned" });
    const jobs = {
      list: vi.fn(async (caller?: string) => [ownedRunning, ownedStopping, ownedFinished, foreignRunning, unowned].filter((entry) => !caller || entry.owner === caller || entry.owner === undefined)),
      kill: vi.fn(async () => "requested" as const),
    };
    const dispose = registerJobArchiveAdmission(bus, jobs);

    const activity = await bus.dispatch<{ sessionId: string; activity: Array<{ kind: string; items?: Array<{ id: string; label?: string }> }> }>(
      WORKSPACE_SESSION_ACTIVITY_CHANNEL,
      { sessionId: session, activity: [] }
    );
    expect(activity.activity).toEqual([
      {
        kind: "job",
        items: [
          { id: "job-1", label: "Build" },
          { id: "job-2", label: "Watch" },
        ],
      },
    ]);

    const refused = await registry.archiveSession(session).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(WorkspaceError);
    expect((refused as WorkspaceError).reason).toBe("WORKSPACE_SESSION_ACTIVE");
    expect((refused as WorkspaceError).code).toBe(409);
    expect((refused as WorkspaceError).activity).toEqual([
      {
        kind: "job",
        items: [
          { id: "job-1", label: "Build" },
          { id: "job-2", label: "Watch" },
        ],
      },
    ]);
    expect(jobs.kill).not.toHaveBeenCalled();

    const archived = await registry.archiveSession(session, { stopActivity: true });
    expect(archived.archivedSessionIds).toContain(session);
    expect(jobs.kill).toHaveBeenCalledWith("job-1", session, "session archived");
    expect(jobs.kill).toHaveBeenCalledWith("job-2", session, "session archived");
    expect(jobs.kill).toHaveBeenCalledTimes(2);

    const stop = await bus.dispatch<{ sessionId: string }>(WORKSPACE_SESSION_STOP_CHANNEL, { sessionId: session });
    expect(stop.sessionId).toBe(session);
    dispose();
  });

  it("logs a job whose kill fails and still kills the other running job", async () => {
    const directory = await tempDir("harness-ws-job-archive-");
    dirs.push(directory);
    const workspaceId = (await registry.create({ path: directory, title: "Jobs" })).workspace.workspaceId;
    const session = (await sessions.createSession({ title: "With jobs" })).sessionId;
    await registry.attachSession(workspaceId, session);

    const jobs = {
      list: vi.fn(async () => [
        job({ id: "job-1", label: "Build", owner: session }),
        job({ id: "job-2", label: "Watch", owner: session }),
      ]),
      kill: vi.fn(async (id: string) => {
        if (id === "job-1") throw new Error("kill refused");
        return "requested" as const;
      }),
    };
    const dispose = registerJobArchiveAdmission(bus, jobs);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await bus.dispatch<{ sessionId: string }>(WORKSPACE_SESSION_STOP_CHANNEL, { sessionId: session });
      expect(jobs.kill).toHaveBeenCalledWith("job-1", session, "session archived");
      expect(jobs.kill).toHaveBeenCalledWith("job-2", session, "session archived");
      expect(
        warn.mock.calls.some((args) => args.map(String).join(" ").includes('killing "job-1"'))
      ).toBe(true);
    } finally {
      warn.mockRestore();
      dispose();
    }
  });
});
