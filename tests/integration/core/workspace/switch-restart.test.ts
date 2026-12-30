import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { WorkspaceFiles } from "../../../../src/backend/core/workspace/WorkspaceFiles";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../../../unit/core/tools/support";
import { afterEach, describe } from "vitest";

describe("integration: workspace switch and fs restart persistence", () => {
  const reporter = installReporter("integration-workspace-switch-restart");
  const dirs: string[] = [];
  let alias: string;
  let registry: WorkspaceRegistry | undefined;

  async function newDir(prefix: string): Promise<string> {
    const directory = await tempDir(prefix);
    dirs.push(directory);
    return directory;
  }

  afterEach(async () => {
    await registry?.dispose();
    if (alias) Adapter.unregister(alias);
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "STEP 1 - workspaces, order, active workspace and archived/pinned sets survive a dispose + re-init on the same fs root",
    async () => {
      const report = newReport();
      const dataRoot = await newDir("harness-ws-restart-data-");
      const rootA = await newDir("harness-ws-restart-a-");
      const rootB = await newDir("harness-ws-restart-b-");
      await writeFile(join(rootA, "hello.txt"), "persisted file", "utf8");
      alias = `harness-ws-restart-${randomUUID()}`;

      registry = new WorkspaceRegistry();
      await registry.initialize(
        {},
        { adapter: "fs", root: dataRoot, alias, watch: false }
      );
      const first = await registry.create({ path: rootA, title: "A" });
      const second = await registry.create({ path: rootB, title: "B" });
      const firstId = first.workspace.workspaceId;
      const secondId = second.workspace.workspaceId;
      await registry.insertBefore(firstId, secondId);
      await registry.select(secondId);
      await registry.archiveSession("archived-session");
      await registry.pinSession("pinned-session");

      const before = await registry.baseline();
      report.assertToEqual([firstId, secondId], before.workspaceIds, "order before restart");
      report.assertToBe(secondId, before.activeWorkspaceId, "active before restart");
      report.assertToEqual(
        ["archived-session"],
        before.archivedSessionIds,
        "archived before restart"
      );
      report.assertToEqual(
        ["pinned-session"],
        before.pinnedSessionIds,
        "pinned before restart"
      );

      await registry.dispose();
      registry = new WorkspaceRegistry();
      await registry.initialize(
        {},
        { adapter: "fs", root: dataRoot, alias, watch: false }
      );

      const after = await registry.baseline();
      report.assertToEqual([firstId, secondId], after.workspaceIds, "order after restart");
      report.assertToBe(secondId, after.activeWorkspaceId, "active after restart");
      report.assertToEqual(
        ["archived-session"],
        after.archivedSessionIds,
        "archived after restart"
      );
      report.assertToEqual(
        ["pinned-session"],
        after.pinnedSessionIds,
        "pinned after restart"
      );
      report.assertToBe("A", after.items[0].title, "first workspace title after restart");
      report.assertToBe("B", after.items[1].title, "second workspace title after restart");

      const files = new WorkspaceFiles();
      files.initialize(registry, {});
      const read = await files.read(firstId, "hello.txt");
      report.assertToBe("persisted file", read.text, "workspace file still reads after restart");
      report.assertToBe(true, read.eof, "read reaches eof");

      await submitReport(reporter, report, {
        status: 200,
        data: { before, after, read },
      });
    }
  );
});
