import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  WorkspaceError,
  WorkspaceRegistry,
  type WorkspaceRegistryConfig,
} from "../../../../src/backend/core/workspace";
import { captureRejection } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, afterEach } from "vitest";

interface IndexCounters {
  measuring: boolean;
  live: number;
  maxLive: number;
  calls: string[];
}

interface IndexHarness {
  registry: WorkspaceRegistry;
  sessions: SessionLogService;
  counters: IndexCounters;
}

describe("WorkspaceRegistry bounded indexing", () => {
  const reporter = installReporter("unit-workspace-index-bounds");
  const dirs: string[] = [];
  const registries: WorkspaceRegistry[] = [];

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  async function start(config: WorkspaceRegistryConfig): Promise<IndexHarness> {
    const alias = `harness-workspace-index-${randomUUID()}`;
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    const counters: IndexCounters = {
      measuring: false,
      live: 0,
      maxLive: 0,
      calls: [],
    };
    const deps = {
      sessions: {
        getSession: async (sessionId: string) => {
          if (counters.measuring) {
            counters.live += 1;
            counters.maxLive = Math.max(counters.maxLive, counters.live);
            counters.calls.push(sessionId);
          }
          try {
            await sleep(2);
            return await sessions.getSession(sessionId);
          } finally {
            if (counters.measuring) counters.live -= 1;
          }
        },
        isTurnRunning: (sessionId: string) =>
          sessions.isTurnRunning(sessionId),
        cancelRunningTurns: (sessionId: string, reason?: unknown) =>
          sessions.cancelRunningTurns(sessionId, reason),
      },
    };
    const registry = new WorkspaceRegistry();
    await registry.initialize(deps, { adapter: "ram", alias, ...config });
    registries.push(registry);
    return { registry, sessions, counters };
  }

  /** Drains any background run, then resets the probe for one measured pass. */
  async function prime(harness: IndexHarness): Promise<void> {
    harness.counters.measuring = false;
    await harness.registry.indexSessions();
    harness.counters.calls.length = 0;
    harness.counters.live = 0;
    harness.counters.maxLive = 0;
    harness.counters.measuring = true;
  }

  async function seedWorkspace(
    harness: IndexHarness,
    count: number,
    title = "Index"
  ): Promise<{ workspaceId: string; orderedSessionIds: string[] }> {
    const directory = await newDir(`harness-ws-index-${title.toLowerCase()}-`);
    const created = await harness.registry.create({ path: directory, title });
    const workspaceId = created.workspace.workspaceId;
    let orderedSessionIds: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const session = await harness.sessions.createSession({
        title: `${title}-session-${index}`,
        model: "mock-model",
      });
      const attached = await harness.registry.attachSession(
        workspaceId,
        session.sessionId
      );
      orderedSessionIds = attached.workspace.sessionIds;
    }
    return { workspaceId, orderedSessionIds };
  }

  afterEach(async () => {
    while (registries.length) await registries.pop()!.dispose();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - concurrent indexing never exceeds indexConcurrency getSession calls in flight",
    async () => {
      const report = newReport();
      const harness = await start({ indexConcurrency: 3, indexLimit: 50 });
      const { workspaceId, orderedSessionIds } = await seedWorkspace(
        harness,
        12,
        "Concurrency"
      );
      report.assertToBe(12, orderedSessionIds.length, "seeded twelve sessions");

      await prime(harness);
      const status = await harness.registry.indexWorkspace(workspaceId);
      harness.counters.measuring = false;

      report.assertToBe(3, status.indexConcurrency, "configured concurrency");
      report.assertToBeGreaterThanOrEqual(
        3,
        harness.counters.maxLive,
        "concurrency reached the configured width"
      );
      report.assertToBe(
        3,
        harness.counters.maxLive,
        "never more than indexConcurrency resolutions in flight"
      );
      report.assertToEqual(
        12,
        status.indexed,
        "every session inside the limit resolved"
      );
      report.assertToBe(true, status.complete, "run completed");
      report.assertToBe(0, status.pending, "no pending work remains");
      report.assertToBe(12, harness.counters.calls.length, "one getSession call per session");

      await submitReport(reporter, report, {
        status: 200,
        data: { status, maxLive: harness.counters.maxLive },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a bounded run resolves exactly indexLimit sessions and none beyond the limit",
    async () => {
      const report = newReport();
      const harness = await start({ indexConcurrency: 2, indexLimit: 5 });
      const { workspaceId, orderedSessionIds } = await seedWorkspace(
        harness,
        12,
        "Limit"
      );
      report.assertToBe(12, orderedSessionIds.length, "seeded twelve sessions");

      const withinLimit = orderedSessionIds.slice(0, 5);
      const beyondLimit = orderedSessionIds.slice(5);

      await prime(harness);
      const status = await harness.registry.indexWorkspace(workspaceId);
      harness.counters.measuring = false;

      report.assertToBe(5, status.indexLimit, "configured limit");
      report.assertToBe(2, status.indexConcurrency, "configured concurrency");
      report.assertToBe(5, status.indexed, "indexed exactly indexLimit sessions");
      report.assertToBe(0, status.pending, "no pending work inside the limit");
      report.assertToBe(true, status.complete, "run reports complete");
      report.assertToBe(5, harness.counters.calls.length, "exactly indexLimit getSession calls");

      const resolved = new Set(harness.counters.calls);
      report.assertToEqual(
        new Set(withinLimit),
        resolved,
        "resolved the first indexLimit sessions in order"
      );
      for (const sessionId of beyondLimit) {
        report.assertToBe(
          false,
          resolved.has(sessionId),
          `session beyond the limit was not resolved (${sessionId})`
        );
      }

      const live = await harness.registry.indexStatus();
      report.assertToBe(5, live.indexed, "status reports the settled run");
      report.assertToBe(0, live.pending, "status reports no pending work");
      report.assertToBe(true, live.complete, "status reports the run complete");
      report.assertToBe(5, live.indexLimit, "status carries the limit");
      report.assertToBe(2, live.indexConcurrency, "status carries the concurrency");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          status,
          resolved: [...resolved],
          beyondLimit,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - the index enriches an active session descriptor with its title, model, and updatedAt",
    async () => {
      const report = newReport();
      const harness = await start({ indexConcurrency: 2, indexLimit: 20 });
      const directory = await newDir("harness-ws-index-enrich-");
      const created = await harness.registry.create({
        path: directory,
        title: "Enrich",
      });
      const workspaceId = created.workspace.workspaceId;
      const session = await harness.sessions.createSession({
        title: "Enriched session",
        model: "mock-model",
      });
      await harness.registry.attachSession(workspaceId, session.sessionId);
      harness.sessions.beginTurn(session.sessionId, new AbortController());

      await prime(harness);
      const status = await harness.registry.indexWorkspace(workspaceId);
      harness.counters.measuring = false;
      report.assertToBe(1, status.indexed, "the single session indexed");

      const view = await harness.registry.get(workspaceId);
      const entry = view?.activity?.activeSessions?.[0];
      report.assertToBe(session.sessionId, entry?.sessionId, "active session described");
      report.assertToBe("running", entry?.state, "live turn keeps the running state");
      report.assertToBe("Enriched session", entry?.title, "title comes from the index");
      report.assertToBe("mock-model", entry?.model, "model comes from the index");
      report.assertToBe(
        true,
        typeof entry?.updatedAt === "number" && Number.isFinite(entry.updatedAt),
        "updatedAt is an epoch millisecond number"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { entry },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a non-positive or non-integer index configuration throws WORKSPACE_INVALID_INDEX (400)",
    async () => {
      const report = newReport();
      const alias = `harness-workspace-index-bad-${randomUUID()}`;
      const sessions = new SessionLogService();
      await sessions.initialize({ adapter: "ram", alias });

      const fractionalLimit = await captureRejection(
        new WorkspaceRegistry().initialize(
          { sessions },
          { adapter: "ram", alias, indexConcurrency: 2, indexLimit: 2.5 }
        )
      );
      report.assertToBe(
        "WORKSPACE_INVALID_INDEX",
        (fractionalLimit as WorkspaceError).reason,
        "fractional limit reason"
      );
      report.assertToBe(400, (fractionalLimit as WorkspaceError).code, "fractional limit status");

      const zeroConcurrency = await captureRejection(
        new WorkspaceRegistry().initialize(
          { sessions },
          { adapter: "ram", alias, indexConcurrency: 0, indexLimit: 20 }
        )
      );
      report.assertToBe(
        "WORKSPACE_INVALID_INDEX",
        (zeroConcurrency as WorkspaceError).reason,
        "zero concurrency reason"
      );
      report.assertToBe(400, (zeroConcurrency as WorkspaceError).code, "zero concurrency status");

      const negativeConcurrency = await captureRejection(
        new WorkspaceRegistry().initialize(
          { sessions },
          { adapter: "ram", alias, indexConcurrency: -1, indexLimit: 20 }
        )
      );
      report.assertToBe(
        "WORKSPACE_INVALID_INDEX",
        (negativeConcurrency as WorkspaceError).reason,
        "negative concurrency reason"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { validated: ["indexConcurrency", "indexLimit"] },
      });
    }
  );
});
