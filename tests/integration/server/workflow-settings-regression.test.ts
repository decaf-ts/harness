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
import {
  bootHarnessFromLib,
  WORKFLOW_PLUGIN,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-workflow-settings-regression-")
);

delete process.env.WORKFLOW__POTETO__DEFAULT_ENABLED;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: workflow settings validation and live poteto default", () => {
  const reporter = installReporter(
    "integration-server-workflow-settings-regression"
  );
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1978-workflow-settings" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - PUT /workflow/settings applies potetoDefault live to sessions with no explicit override",
    async () => {
      const report = newReport();
      const sessionId = "live-default-session";

      const initialSettings = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`
      );
      report.assertToBe(200, initialSettings.status, "initial settings status");
      report.assertToBe(
        false,
        initialSettings.body.potetoDefault,
        "initial poteto default"
      );

      const initialStatus = await request<Record<string, any>>(
        `${baseUrl}/workflow/sessions/${sessionId}/poteto`
      );
      report.assertToBe(200, initialStatus.status, "initial status code");
      report.assertToBe(false, initialStatus.body.enabled, "initial enabled");
      report.assertToBe("default", initialStatus.body.source, "initial source");

      const enabled = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { potetoDefault: true }
      );
      report.assertToBe(200, enabled.status, "enable status");
      report.assertToBe(true, enabled.body.potetoDefault, "enable persisted");

      const enabledStatus = await request<Record<string, any>>(
        `${baseUrl}/workflow/sessions/${sessionId}/poteto`
      );
      report.assertToBe(200, enabledStatus.status, "enabled status code");
      report.assertToBe(true, enabledStatus.body.enabled, "live enabled");
      report.assertToBe("default", enabledStatus.body.source, "enabled source");

      const persisted = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`
      );
      report.assertToBe(true, persisted.body.potetoDefault, "settings readback");

      const disabled = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { potetoDefault: false }
      );
      report.assertToBe(200, disabled.status, "disable status");
      report.assertToBe(false, disabled.body.potetoDefault, "disable persisted");

      const disabledStatus = await request<Record<string, any>>(
        `${baseUrl}/workflow/sessions/${sessionId}/poteto`
      );
      report.assertToBe(false, disabledStatus.body.enabled, "live disabled");
      report.assertToBe(
        "default",
        disabledStatus.body.source,
        "disabled source"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          initial: initialStatus.body,
          enabled: enabledStatus.body,
          disabled: disabledStatus.body,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - malformed settings are rejected with 400 and budget:null still clears the stored value",
    async () => {
      const report = newReport();

      const numericBudget = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { budget: 123 }
      );
      report.assertToBe(400, numericBudget.status, "numeric budget is 400");

      const nonBooleanPoteto = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { potetoDefault: "yes" }
      );
      report.assertToBe(
        400,
        nonBooleanPoteto.status,
        "non-boolean potetoDefault is 400"
      );

      const seeded = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { budget: "12k" }
      );
      report.assertToBe(200, seeded.status, "seed budget status");
      report.assertToBe("12k", seeded.body.budget, "seed budget value");

      const cleared = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { budget: null }
      );
      report.assertToBe(200, cleared.status, "clear budget status");
      report.assertToBe(undefined, cleared.body.budget, "budget cleared");

      const readBack = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`
      );
      report.assertToBe(200, readBack.status, "settings readback status");
      report.assertToBe(undefined, readBack.body.budget, "budget stays cleared");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          numericBudget: numericBudget.status,
          nonBooleanPoteto: nonBooleanPoteto.status,
          seeded: seeded.body,
          cleared: cleared.body,
        },
      });
    }
  );
});
