import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Repository } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../../unit/core/tools/support";
import { afterEach, describe } from "vitest";

const PROJECT_ID = "project-original";
const WORKSPACE_ID = "workspace-target";

describe("integration: reloaded session context update after an fs restart", () => {
  const reporter = installReporter(
    "integration-session-reloaded-context-update"
  );
  const aliases: string[] = [];
  const roots: string[] = [];

  afterEach(async () => {
    while (aliases.length) {
      try {
        Adapter.unregister(aliases.pop()!);
      } catch {
        // the service may have released it already
      }
    }
    while (roots.length) {
      await removeDir(roots.pop()!);
    }
  });

  const clearRepositoryCache = (): void => {
    const cache = (
      Repository as unknown as { _cache?: Record<string, unknown> }
    )._cache;
    if (!cache) return;
    for (const key of Object.keys(cache)) delete cache[key];
  };

  const restart = async (
    root: string,
    alias: string
  ): Promise<SessionLogService> => {
    try {
      Adapter.unregister(alias);
    } catch {
      // first boot has no adapter to release
    }
    clearRepositoryCache();
    const service = new SessionLogService();
    await service.initialize({ adapter: "fs", root, alias, watch: false });
    return service;
  };

  void itReportsOnFailure(
    "updates project -> workspace -> none after reload without date validation errors",
    async () => {
      const report = newReport();
      const root = await tempDir("harness-reloaded-context-");
      roots.push(root);

      const alias = `harness-reloaded-context-${randomUUID()}`;
      aliases.push(alias);
      const first = await restart(root, alias);
      const created = await first.createSession({
        title: "Reloaded context session",
        model: "mock-model",
        projectId: PROJECT_ID,
      });

      report.assertToBe(
        true,
        created.createdAt instanceof Date,
        "created session createdAt is a Date"
      );
      report.assertToBe(
        true,
        created.updatedAt instanceof Date,
        "created session updatedAt is a Date"
      );
      const createdAtMs = created.createdAt.getTime();
      const createdUpdatedAtMs = created.updatedAt.getTime();

      // Crash/restart: drop the adapter and open a fresh filesystem adapter
      // against the same root through a new SessionLogService instance.
      const reloaded = await restart(root, alias);
      const session = await reloaded.getSession(created.sessionId);

      report.assertToBe(
        PROJECT_ID,
        session.projectId,
        "reloaded project context"
      );
      report.assertToBe(
        true,
        session.createdAt instanceof Date,
        "reloaded createdAt is a Date"
      );
      report.assertToBe(
        true,
        session.updatedAt instanceof Date,
        "reloaded updatedAt is a Date"
      );
      report.assertToBe(
        createdAtMs,
        session.createdAt.getTime(),
        "reloaded createdAt timestamp"
      );
      report.assertToBe(
        createdUpdatedAtMs,
        session.updatedAt.getTime(),
        "reloaded updatedAt timestamp"
      );

      const toWorkspace = await reloaded.updateSession(session.sessionId, {
        projectId: "",
        workspaceId: WORKSPACE_ID,
      });
      report.assertToBe(
        true,
        toWorkspace.createdAt instanceof Date,
        "project -> workspace createdAt is a Date"
      );
      report.assertToBe(
        true,
        toWorkspace.updatedAt instanceof Date,
        "project -> workspace updatedAt is a Date"
      );
      report.assertToBe(
        false,
        Boolean(toWorkspace.projectId),
        "project context cleared when switching to workspace"
      );
      report.assertToBe(
        WORKSPACE_ID,
        toWorkspace.workspaceId,
        "workspace context set"
      );

      // Confirm the workspace scope was persisted, not only cached in memory.
      const workspaceReload = await restart(root, alias);
      const persistedWorkspace = await workspaceReload.getSession(
        session.sessionId
      );

      report.assertToBe(
        false,
        Boolean(persistedWorkspace.projectId),
        "persisted project context cleared"
      );
      report.assertToBe(
        WORKSPACE_ID,
        persistedWorkspace.workspaceId,
        "persisted workspace context"
      );
      report.assertToBe(
        true,
        persistedWorkspace.createdAt instanceof Date,
        "persisted workspace createdAt is a Date"
      );
      report.assertToBe(
        true,
        persistedWorkspace.updatedAt instanceof Date,
        "persisted workspace updatedAt is a Date"
      );

      const toNone = await workspaceReload.updateSession(session.sessionId, {
        projectId: "",
        workspaceId: "",
      });
      report.assertToBe(
        true,
        toNone.createdAt instanceof Date,
        "workspace -> none createdAt is a Date"
      );
      report.assertToBe(
        true,
        toNone.updatedAt instanceof Date,
        "workspace -> none updatedAt is a Date"
      );
      report.assertToBe(
        false,
        Boolean(toNone.projectId),
        "project context stays cleared"
      );
      report.assertToBe(
        false,
        Boolean(toNone.workspaceId),
        "workspace context cleared"
      );
      report.assertToBe(
        createdAtMs,
        toNone.createdAt.getTime(),
        "createdAt preserved across context updates"
      );
      report.assertToBeGreaterThanOrEqual(
        createdAtMs,
        toNone.updatedAt.getTime(),
        "updatedAt is not older than createdAt"
      );

      // Confirm the none scope is durable.
      const noneReload = await restart(root, alias);
      const persistedNone = await noneReload.getSession(session.sessionId);

      report.assertToBe(
        false,
        Boolean(persistedNone.projectId),
        "persisted project stays cleared"
      );
      report.assertToBe(
        false,
        Boolean(persistedNone.workspaceId),
        "persisted workspace stays cleared"
      );
      report.assertToBe(
        true,
        persistedNone.createdAt instanceof Date,
        "persisted none createdAt is a Date"
      );
      report.assertToBe(
        true,
        persistedNone.updatedAt instanceof Date,
        "persisted none updatedAt is a Date"
      );
      report.assertToBe(
        createdAtMs,
        persistedNone.createdAt.getTime(),
        "persisted createdAt timestamp unchanged"
      );

      await submitReport(
        reporter,
        report,
        {
          status: 200,
          data: {
            sessionId: session.sessionId,
            context: {
              projectId: persistedNone.projectId ?? null,
              workspaceId: persistedNone.workspaceId ?? null,
            },
          },
        },
        {
          sessionId: session.sessionId,
          createdAt: persistedNone.createdAt.toISOString(),
          updatedAt: persistedNone.updatedAt.toISOString(),
        }
      );
    }
  );
});
