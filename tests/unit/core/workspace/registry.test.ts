import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  WORKSPACE_REGISTRY_CHANNEL,
  WorkspaceRegistry,
} from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceError } from "../../../../src/backend/core/workspace/errors";
import type { WorkspaceFollowFrame } from "../../../../src/backend/core/workspace/types";
import { captureRejection, nextTick } from "../helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, beforeEach, afterEach } from "vitest";

describe("WorkspaceRegistry (RAM adapter)", () => {
  const reporter = installReporter("unit-workspace-registry");
  const dirs: string[] = [];
  let bus: EventBus;
  let registry: WorkspaceRegistry;
  let alias: string;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  beforeEach(async () => {
    alias = `harness-workspace-registry-${randomUUID()}`;
    bus = new EventBus();
    bus.clear();
    registry = new WorkspaceRegistry();
    await registry.initialize({ bus }, { adapter: "ram", alias });
  });

  afterEach(async () => {
    await registry.dispose();
    bus.clear();
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - create canonicalizes an existing directory and re-create by the same path is idempotent",
    async () => {
      const report = newReport();
      const directory = await newDir("harness-ws-create-");
      const canonical = await realpath(directory);

      const first = await registry.create({ path: directory });
      report.assertToBe(true, first.created, "first create reports created");
      report.assertToBe(canonical, first.workspace.path, "path is canonicalized");
      report.assertToBe(
        canonical.split("/").pop(),
        first.workspace.title,
        "default title is the basename"
      );
      report.assertToBe(
        true,
        first.workspace.createdAt.length > 0,
        "createdAt is an ISO string"
      );

      const again = await registry.create({ path: canonical });
      report.assertToBe(false, again.created, "re-create reports created:false");
      report.assertToBe(
        first.workspace.workspaceId,
        again.workspace.workspaceId,
        "re-create returns the same workspace"
      );
      report.assertToBe(1, (await registry.list()).length, "only one record");

      const missing = await captureRejection(
        registry.create({ path: `${directory}/does-not-exist` })
      );
      report.assertToBe(
        "WORKSPACE_INVALID_PATH",
        (missing as WorkspaceError).reason,
        "missing path reason"
      );
      report.assertToBe(400, (missing as WorkspaceError).code, "missing path status");

      await submitReport(reporter, report, {
        status: 200,
        data: { workspace: first.workspace },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - list preserves registry order and get/resolveByPath resolve records",
    async () => {
      const report = newReport();
      const firstDir = await newDir("harness-ws-order-a-");
      const secondDir = await newDir("harness-ws-order-b-");
      const first = await registry.create({ path: firstDir, title: "First" });
      const second = await registry.create({ path: secondDir, title: "Second" });

      const listed = await registry.list();
      report.assertToEqual(
        [second.workspace.workspaceId, first.workspace.workspaceId],
        listed.map((item) => item.workspaceId),
        "list is newest-first"
      );

      const fetched = await registry.get(first.workspace.workspaceId);
      report.assertToBeDefined(fetched, "get returns a workspace");
      report.assertToBe("First", fetched?.title, "get returns the stored title");
      report.assertToBe(
        undefined,
        await registry.get("workspace-unknown"),
        "unknown get returns undefined"
      );

      const resolved = await registry.resolveByPath(secondDir);
      report.assertToBe(
        second.workspace.workspaceId,
        resolved?.workspaceId,
        "resolveByPath finds the canonical record"
      );
      const unregisteredDir = await newDir("harness-ws-order-unregistered-");
      report.assertToBe(
        undefined,
        await registry.resolveByPath(unregisteredDir),
        "an existing but unregistered path returns undefined"
      );
      const missing = await captureRejection(
        registry.resolveByPath(`${firstDir}/missing-dir`)
      );
      report.assertToBe(
        "WORKSPACE_INVALID_PATH",
        (missing as WorkspaceError).reason,
        "a missing path is rejected"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { listed },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - rename rejects a duplicate title (409) and a blank title (400) then applies a valid rename",
    async () => {
      const report = newReport();
      const firstDir = await newDir("harness-ws-rename-a-");
      const secondDir = await newDir("harness-ws-rename-b-");
      const first = await registry.create({ path: firstDir, title: "Alpha" });
      await registry.create({ path: secondDir, title: "Beta" });

      const conflict = await captureRejection(
        registry.rename(first.workspace.workspaceId, "Beta")
      );
      report.assertToBe(
        "WORKSPACE_NAME_CONFLICT",
        (conflict as WorkspaceError).reason,
        "duplicate title reason"
      );
      report.assertToBe(409, (conflict as WorkspaceError).code, "duplicate title status");

      const blank = await captureRejection(
        registry.rename(first.workspace.workspaceId, "   ")
      );
      report.assertToBe(
        "WORKSPACE_INVALID_TITLE",
        (blank as WorkspaceError).reason,
        "blank title reason"
      );
      report.assertToBe(400, (blank as WorkspaceError).code, "blank title status");

      const renamed = await registry.rename(
        first.workspace.workspaceId,
        "  Alpha Two  "
      );
      report.assertToBe("Alpha Two", renamed.workspace.title, "title is trimmed");
      report.assertToBe(
        "Alpha Two",
        (await registry.get(first.workspace.workspaceId))?.title,
        "rename is persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { workspace: renamed.workspace },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - insertBefore reorders and delete removes the record while reassigning the active workspace",
    async () => {
      const report = newReport();
      const aDir = await newDir("harness-ws-reorder-a-");
      const bDir = await newDir("harness-ws-reorder-b-");
      const cDir = await newDir("harness-ws-reorder-c-");
      const a = await registry.create({ path: aDir, title: "A" });
      const b = await registry.create({ path: bDir, title: "B" });
      const c = await registry.create({ path: cDir, title: "C" });
      const aId = a.workspace.workspaceId;
      const bId = b.workspace.workspaceId;
      const cId = c.workspace.workspaceId;

      report.assertToEqual([cId, bId, aId], (await registry.list()).map((w) => w.workspaceId), "initial order");

      await registry.insertBefore(aId, cId);
      report.assertToEqual(
        [aId, cId, bId],
        (await registry.baseline()).workspaceIds,
        "insertBefore moves A before C"
      );

      const invalid = await captureRejection(
        registry.insertBefore("workspace-unknown", cId)
      );
      report.assertToBe(
        "WORKSPACE_ORDER_INVALID",
        (invalid as WorkspaceError).reason,
        "unknown reorder reason"
      );
      report.assertToBe(404, (invalid as WorkspaceError).code, "unknown reorder status");

      report.assertToBe(true, await registry.delete(aId), "delete reports true");
      report.assertToBe(false, await registry.delete(aId), "second delete reports false");
      report.assertToBe(
        undefined,
        await registry.get(aId),
        "deleted workspace is gone"
      );
      report.assertToEqual([cId, bId], (await registry.baseline()).workspaceIds, "order after delete");

      await submitReport(reporter, report, {
        status: 200,
        data: { order: (await registry.baseline()).workspaceIds },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - select persists the active workspace and baseline exposes it",
    async () => {
      const report = newReport();
      const aDir = await newDir("harness-ws-select-a-");
      const bDir = await newDir("harness-ws-select-b-");
      const a = await registry.create({ path: aDir, title: "A" });
      const b = await registry.create({ path: bDir, title: "B" });

      const initial = await registry.baseline();
      report.assertToBe(
        a.workspace.workspaceId,
        initial.activeWorkspaceId,
        "first created workspace becomes active"
      );

      const selected = await registry.select(b.workspace.workspaceId);
      report.assertToBe(
        b.workspace.workspaceId,
        selected?.workspace.workspaceId,
        "select returns the workspace"
      );
      report.assertToBe(
        b.workspace.workspaceId,
        (await registry.baseline()).activeWorkspaceId,
        "active workspace is persisted in baseline"
      );

      const unknown = await captureRejection(
        registry.select("workspace-unknown")
      );
      report.assertToBe(
        "WORKSPACE_NOT_FOUND",
        (unknown as WorkspaceError).reason,
        "selecting an unknown workspace fails"
      );
      report.assertToBe(404, (unknown as WorkspaceError).code, "unknown select status");

      await submitReport(reporter, report, {
        status: 200,
        data: { baseline: await registry.baseline() },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - baseline has the reconnect shape and the EventBus observes every mutation frame",
    async () => {
      const report = newReport();
      const frames: WorkspaceFollowFrame[] = [];
      bus.register(
        WORKSPACE_REGISTRY_CHANNEL,
        "emit",
        (frame: WorkspaceFollowFrame) => {
          frames.push(frame);
        }
      );

      const aDir = await newDir("harness-ws-frames-a-");
      const bDir = await newDir("harness-ws-frames-b-");
      const a = await registry.create({ path: aDir, title: "A" });
      const b = await registry.create({ path: bDir, title: "B" });
      const aId = a.workspace.workspaceId;
      const bId = b.workspace.workspaceId;

      await registry.insertBefore(aId, bId);
      await registry.rename(aId, "A renamed");
      await registry.archiveSession("session-archived");
      await registry.pinSession("session-pinned");
      await registry.delete(bId);
      await nextTick(20);

      const baseline = await registry.baseline();
      report.assertToBe(1, baseline.items.length, "baseline items count");
      report.assertToEqual([aId], baseline.workspaceIds, "baseline workspaceIds");
      report.assertToEqual(["session-archived"], baseline.archivedSessionIds, "baseline archived");
      report.assertToEqual(["session-pinned"], baseline.pinnedSessionIds, "baseline pinned");
      report.assertToBe(aId, baseline.activeWorkspaceId, "baseline active workspace");

      const types = new Set(frames.map((frame) => frame.type));
      for (const expected of [
        "upsert",
        "active",
        "order",
        "archived",
        "pinned",
        "remove",
      ]) {
        report.assertToBe(
          true,
          types.has(expected as WorkspaceFollowFrame["type"]),
          `observed ${expected} frame`
        );
      }
      report.assertToBe(
        true,
        frames.some(
          (frame) => frame.type === "remove" && frame.workspaceId === bId
        ),
        "remove frame names the deleted workspace"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { baseline, frameTypes: [...types] },
      });
    }
  );

  void itReportsOnFailure(
    "the folder of a task is in no list and is found by its id",
    async () => {
      const report = newReport();
      const frames: WorkspaceFollowFrame[] = [];
      bus.register(
        WORKSPACE_REGISTRY_CHANNEL,
        "emit",
        (frame: WorkspaceFollowFrame) => {
          frames.push(frame);
        }
      );
      const plain = await newDir("harness-ws-plain-");
      const folder = await newDir("harness-ws-task-folder-");
      const normal = await registry.create({ path: plain, title: "Normal" });
      const task = await registry.create({
        path: folder,
        title: "wt: task-12345678",
        taskId: "task-12345678-aaaa-bbbb-cccc-000000000001",
      });
      await nextTick(20);
      const taskFrames = frames.filter(
        (frame) =>
          (frame.type === "upsert" || frame.type === "remove") &&
          frame.workspace.workspaceId === task.workspace.workspaceId
      );
      // Only the plain workspace was published; the folder of a task is silent.
      const plainUpserts = frames.filter(
        (frame) => frame.type === "upsert"
      );
      report.assertToBe(1, plainUpserts.length, "one upsert frame");
      report.assertToBe(
        normal.workspace.workspaceId,
        plainUpserts[0]!.type === "upsert"
          ? plainUpserts[0]!.workspace.workspaceId
          : "",
        "the frame is the plain workspace"
      );

      const listed = await registry.list();
      report.assertToEqual(
        [normal.workspace.workspaceId],
        listed.map((workspace) => workspace.workspaceId),
        "the list has no task folder"
      );
      const baseline = await registry.baseline();
      report.assertToEqual(
        [normal.workspace.workspaceId],
        baseline.workspaceIds,
        "the baseline has no task folder"
      );
      const fetched = await registry.get(task.workspace.workspaceId);
      report.assertToBe(
        "task-12345678-aaaa-bbbb-cccc-000000000001",
        fetched?.taskId,
        "get finds the task folder and its taskId"
      );
      report.assertToBe(
        folder,
        await registry.resolveByPath(folder).then((view) => view?.path),
        "resolveByPath finds the task folder"
      );
      report.assertToBe(
        folder,
        await registry.requireRoot(task.workspace.workspaceId),
        "requireRoot gives its path"
      );

      await registry.attachSession(task.workspace.workspaceId, "session-1");
      await nextTick(20);
      const framesAfterAttach = frames.filter(
        (frame) =>
          (frame.type === "upsert" || frame.type === "remove") &&
          frame.workspace.workspaceId === task.workspace.workspaceId
      );
      report.assertToBe(
        0,
        framesAfterAttach.length,
        "attaching a conversation publishes nothing for the folder"
      );

      // Read again from the stored rows with a fresh registry.
      const reloaded = new WorkspaceRegistry();
      await reloaded.initialize({ bus }, { adapter: "ram", alias });
      const againList = await reloaded.list();
      report.assertToEqual(
        [normal.workspace.workspaceId],
        againList.map((workspace) => workspace.workspaceId),
        "the list after a reload has no task folder"
      );
      const againTask = await reloaded.get(task.workspace.workspaceId);
      report.assertToBe(
        "task-12345678-aaaa-bbbb-cccc-000000000001",
        againTask?.taskId,
        "the taskId survives the reload and the attached conversation"
      );
      report.assertToBe(
        folder,
        await reloaded.requireRoot(task.workspace.workspaceId),
        "requireRoot still gives its path after a reload"
      );
      report.assertToBe(
        0,
        taskFrames.length,
        "the folder of a task was never published"
      );

      await reloaded.delete(task.workspace.workspaceId);
      await nextTick(20);
      report.assertToBe(
        undefined,
        await reloaded.get(task.workspace.workspaceId),
        "delete removes the row of a task folder"
      );
      report.assertToBe(
        0,
        frames.filter(
          (frame) =>
            (frame.type === "upsert" || frame.type === "remove") &&
            frame.workspace.workspaceId === task.workspace.workspaceId
        ).length,
        "deleting the folder publishes nothing"
      );
      report.assertToEqual(
        [normal.workspace.workspaceId],
        (await reloaded.list()).map((workspace) => workspace.workspaceId),
        "the list is unchanged after deleting the folder"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { listed: againList.length },
      });
    }
  );
});
