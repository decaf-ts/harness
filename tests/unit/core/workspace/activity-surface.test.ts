import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { WorkspaceRegistry } from "../../../../src/backend/core/workspace";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../tools/support";
import { describe, afterEach } from "vitest";

describe("WorkspaceRegistry activity descriptor without dependencies", () => {
  const reporter = installReporter("unit-workspace-activity-surface");
  const dirs: string[] = [];

  afterEach(async () => {
    while (dirs.length) await removeDir(dirs.pop()!);
  });

  void itReportsOnFailure(
    "a registry with no session store and no event bus exposes no activity surface",
    async () => {
      const report = newReport();
      const alias = `harness-workspace-bare-${randomUUID()}`;
      const registry = new WorkspaceRegistry();
      await registry.initialize({}, { adapter: "ram", alias });
      try {
        const directory = await tempDir("harness-ws-bare-");
        dirs.push(directory);
        const created = await registry.create({ path: directory, title: "Bare" });

        const view = await registry.get(created.workspace.workspaceId);
        report.assertToBeDefined(view, "the workspace exists");
        report.assertToBe(undefined, view?.activity, "get omits activity");
        report.assertToBe(
          false,
          Object.prototype.hasOwnProperty.call(view, "activity"),
          "no ghost activity key on the view"
        );

        const [listed] = await registry.list();
        report.assertToBe(undefined, listed?.activity, "list omits activity");

        const baseline = await registry.baseline();
        report.assertToBe(
          undefined,
          baseline.items[0]?.activity,
          "baseline items omit activity"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { view, baseline },
        });
      } finally {
        await registry.dispose();
      }
    }
  );
});
