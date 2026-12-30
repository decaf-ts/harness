import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, putJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, describe, vi } from "vitest";

const RUNNERS_PLUGIN = "@decaf-ts/harness-runners";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-runners-persist-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-runners-persist-home-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-runners-persist-data-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface RunnerView {
  id: string;
  registration: { registered: boolean; registeredAt: string | null };
  assignment: { assigned: boolean; assignedAt: string | null };
}

interface RunnerCatalogView {
  catalogRevision: number;
  assignedRunnerId: string | null;
  runners: RunnerView[];
}

function viewById(catalog: RunnerCatalogView, id: string): RunnerView {
  const found = catalog.runners.find((runner) => runner.id === id);
  if (!found) throw new Error(`runner "${id}" missing from catalog`);
  return found;
}

const bootOptions = {
  persistence: {
    adapter: "fs" as const,
    root: dataRoot,
    alias: "saa-3885-runners-persist",
  },
  port: 0,
  host: "127.0.0.1",
  patchPath: false as const,
  pluginRoots: [join(process.cwd(), "node_modules")],
  enabledPlugins: [RUNNERS_PLUGIN],
};

describe("harness server integration: runner registration and assignment survive a restart", () => {
  const reporter = installReporter("integration-server-runners-persistence");

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - registration and assignment persist across an fs-adapter restart",
    async () => {
      const report = newReport();

      let server = await bootHarnessFromLib(bootOptions);
      const firstUrl = serverUrl(server);

      const registered = await postJson<RunnerView>(
        `${firstUrl}/runners/native/register`,
        {}
      );
      report.assertToBe(201, registered.status, "register status");
      const registeredAt = registered.body.registration.registeredAt as string;
      report.assertToBe("string", typeof registeredAt, "registeredAt recorded");

      const assigned = await putJson<RunnerView>(
        `${firstUrl}/runners/native/assignment`,
        {}
      );
      report.assertToBe(200, assigned.status, "assign status");
      report.assertToBe(true, assigned.body.assignment.assigned, "assigned");

      await server.close();

      server = await bootHarnessFromLib(bootOptions);
      const secondUrl = serverUrl(server);

      const restored = await request<RunnerCatalogView>(`${secondUrl}/runners`);
      report.assertToBe(200, restored.status, "catalog after restart status");
      const native = viewById(restored.body, "native");
      report.assertToBe(true, native.registration.registered, "registration persisted");
      report.assertToEqual(
        registeredAt,
        native.registration.registeredAt,
        "registeredAt persisted unchanged"
      );
      report.assertToBe(
        "native",
        restored.body.assignedRunnerId,
        "assignedRunnerId persisted"
      );
      report.assertToBe(true, native.assignment.assigned, "runner still assigned");

      await server.close();

      await submitReport(reporter, report, {
        status: restored.status,
        data: restored.body,
      });
    }
  );
});
