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
import { putJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-budget-persist-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-budget-persist-home-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-budget-persist-data-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__AUTH__TOKEN;
delete process.env.HARNESS__AI__COST;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface BudgetView {
  scope: string;
  projectId: string | null;
  limit: number;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  spent: number;
  state: string;
  updatedAt: string | null;
}

const bootOptions = {
  persistence: {
    adapter: "fs" as const,
    root: dataRoot,
    alias: "saa-3893-budget-persist",
  },
  port: 0,
  host: "127.0.0.1",
  profile: "base",
  patchPath: false as const,
  pluginRoots: [],
};

describe("harness server integration: budget layers survive an fs-adapter restart", () => {
  const reporter = installReporter("integration-server-budget-persistence");

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - company and project budget layers persist across a restart",
    async () => {
      const report = newReport();

      let server = await bootHarnessFromLib(bootOptions);
      let baseUrl = serverUrl(server);

      const companyPut = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        limit: 200,
        currency: "cad",
        warningThreshold: 0.6,
        hardStopThreshold: 0.95,
        providerCaps: { alpha: 40, beta: 0 },
      });
      report.assertToBe(200, companyPut.status, "company PUT status");
      const companyUpdatedAt = companyPut.body.updatedAt;

      const projectPut = await putJson<BudgetView>(`${baseUrl}/ai/budget`, {
        scope: "project",
        projectId: "proj-persist",
        limit: 75,
        currency: "jpy",
        warningThreshold: 0.25,
        hardStopThreshold: 0.5,
        providerCaps: { alpha: 5 },
      });
      report.assertToBe(200, projectPut.status, "project PUT status");
      const projectUpdatedAt = projectPut.body.updatedAt;

      await server.close();

      server = await bootHarnessFromLib(bootOptions);
      baseUrl = serverUrl(server);

      const company = await request<BudgetView>(`${baseUrl}/ai/budget`);
      report.assertToBe(200, company.status, "company GET after restart status");
      report.assertToBe("company", company.body.scope, "company scope after restart");
      report.assertToBe(200, company.body.limit, "company limit persisted");
      report.assertToBe("CAD", company.body.currency, "company currency persisted");
      report.assertToBe(
        0.6,
        company.body.warningThreshold,
        "company warningThreshold persisted"
      );
      report.assertToBe(
        0.95,
        company.body.hardStopThreshold,
        "company hardStopThreshold persisted"
      );
      report.assertToEqual(
        { alpha: 40, beta: 0 },
        company.body.providerCaps,
        "company providerCaps persisted"
      );
      report.assertToBe(
        companyUpdatedAt,
        company.body.updatedAt,
        "company updatedAt persisted"
      );

      const project = await request<BudgetView>(
        `${baseUrl}/ai/budget?scope=project&projectId=proj-persist`
      );
      report.assertToBe(200, project.status, "project GET after restart status");
      report.assertToBe("project", project.body.scope, "project scope after restart");
      report.assertToBe("proj-persist", project.body.projectId, "project id after restart");
      report.assertToBe(75, project.body.limit, "project limit persisted");
      report.assertToBe("JPY", project.body.currency, "project currency persisted");
      report.assertToBe(
        0.25,
        project.body.warningThreshold,
        "project warningThreshold persisted"
      );
      report.assertToBe(
        0.5,
        project.body.hardStopThreshold,
        "project hardStopThreshold persisted"
      );
      report.assertToEqual(
        { alpha: 5 },
        project.body.providerCaps,
        "project providerCaps persisted"
      );
      report.assertToBe(
        projectUpdatedAt,
        project.body.updatedAt,
        "project updatedAt persisted"
      );

      await server.close();

      await submitReport(reporter, report, {
        status: company.status,
        data: { company: company.body, project: project.body },
      });
    }
  );
});
