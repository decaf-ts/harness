import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captureRejection } from "../../unit/core/helpers";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { putJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libCore,
  libService,
  libWorkflow,
  WORKFLOW_PLUGIN,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-roles-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

interface RoleService {
  save(role: string, routes: unknown): Promise<Record<string, any>>;
  snapshot(): Promise<Record<string, any>>;
  catalogue(): Promise<Record<string, any>>;
  setBudget(budget: string | null): Promise<Record<string, any>>;
}

function roleOf(snapshot: Record<string, any>, role: string): any {
  return (snapshot.roles as Array<Record<string, any>>).find(
    (entry) => entry.role === role
  );
}

describe("harness server integration: workflow roles service, HTTP surface and persistence", () => {
  const reporter = installReporter("integration-server-workflow-roles");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let roles: RoleService;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1958-workflow-roles" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    baseUrl = serverUrl(server);
    roles = await libService<RoleService>("harness-workflow-roles");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - WorkflowRoleService.save persists bug-fix and the row is read back from the model",
    async () => {
      const report = newReport();
      const route = { provider: "mock", model: "mock-model" };

      const snapshot = await roles.save("bug-fix", [route]);
      const saved = roleOf(snapshot, "bug-fix");
      report.assertToBe(true, saved?.configured, "bug-fix configured");
      report.assertToEqual([route], saved?.routes, "bug-fix routes");

      const { ModelService } = await libCore();
      const { WorkflowRoleConfiguration } = await libWorkflow();
      const modelService = ModelService.forModel(
        WorkflowRoleConfiguration,
        server.adapter.alias
      );
      const row = await modelService.read("bug-fix");
      report.assertToBe("bug-fix", row.role, "persisted row key");
      report.assertToEqual([route], row.routes, "persisted row routes");

      await submitReport(reporter, report, {
        status: 200,
        data: { saved, row },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - PUT /workflow/roles/:role persists a route and GET /workflow/roles annotates it as served",
    async () => {
      const report = newReport();
      const route = {
        provider: "mock",
        model: "mock-model",
        reasoningEffort: "high",
      };

      const put = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/roles/perf-issue`,
        { routes: [route] }
      );
      report.assertToBe(200, put.status, "PUT role status");
      const configured = roleOf(put.body, "perf-issue");
      report.assertToBe(true, configured?.configured, "perf-issue configured");
      report.assertToEqual([route], configured?.routes, "perf-issue routes");

      const { ModelService } = await libCore();
      const { WorkflowRoleConfiguration } = await libWorkflow();
      const modelService = ModelService.forModel(
        WorkflowRoleConfiguration,
        server.adapter.alias
      );
      const row = await modelService.read("perf-issue");
      report.assertToEqual([route], row.routes, "persisted perf-issue routes");

      const listed = await request<Record<string, any>>(
        `${baseUrl}/workflow/roles`
      );
      report.assertToBe(200, listed.status, "GET roles status");
      report.assertToBe(9, listed.body.roles?.length, "GET roles count");
      const annotated = roleOf(listed.body, "perf-issue");
      report.assertToBe(
        true,
        annotated?.routes?.[0]?.served,
        "perf-issue route marked served"
      );
      report.assertToEqual(
        [],
        annotated?.routes?.[0]?.efforts,
        "served efforts domain"
      );
      const unconfigured = roleOf(listed.body, "swarm workers");
      report.assertToBe(false, unconfigured?.configured, "unconfigured role");

      await submitReport(reporter, report, {
        status: 200,
        data: { configured, annotated, row },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - unknown roles and invalid route shapes are rejected with 400 on both paths",
    async () => {
      const report = newReport();

      const unknownService = await captureRejection(
        roles.save("not-a-role", [{ provider: "mock", model: "mock-model" }])
      );
      report.assertToBe(
        400,
        (unknownService as Record<string, any>).code,
        "service rejects unknown role with 400"
      );

      const shapeService = await captureRejection(
        roles.save("bug-fix", [
          { provider: "mock", model: "mock-model" },
          { provider: "mock", model: "mock-model" },
        ])
      );
      report.assertToBe(
        400,
        (shapeService as Record<string, any>).code,
        "service rejects a two-route single role with 400"
      );

      const emptyService = await captureRejection(roles.save("bug-fix", []));
      report.assertToBe(
        400,
        (emptyService as Record<string, any>).code,
        "service rejects empty routes with 400"
      );

      const unknownHttp = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/roles/not-a-role`,
        { routes: [{ provider: "mock", model: "mock-model" }] }
      );
      report.assertToBe(400, unknownHttp.status, "HTTP rejects unknown role");

      const missingRoutes = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/roles/bug-fix`,
        {}
      );
      report.assertToBe(400, missingRoutes.status, "HTTP rejects missing routes");

      const stringRoutes = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/roles/bug-fix`,
        { routes: "not-an-array" }
      );
      report.assertToBe(400, stringRoutes.status, "HTTP rejects non-array routes");

      const nullBody = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/roles/bug-fix`,
        null
      );
      report.assertToBe(400, nullBody.status, "HTTP rejects a null body");

      const malformedRoute = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/roles/bug-fix`,
        { routes: [{ provider: "", model: "mock-model" }] }
      );
      report.assertToBe(400, malformedRoute.status, "HTTP rejects empty provider");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          unknownService,
          shapeService,
          emptyService,
          unknownHttp: unknownHttp.status,
          missingRoutes: missingRoutes.status,
          stringRoutes: stringRoutes.status,
          nullBody: nullBody.status,
          malformedRoute: malformedRoute.status,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - GET/PUT /workflow/settings round-trip the persisted preferences and reject malformed bodies",
    async () => {
      const report = newReport();

      const initial = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`
      );
      report.assertToBe(200, initial.status, "GET settings status");
      report.assertToBe(false, initial.body.potetoDefault, "initial poteto default");

      const put = await putJson<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        { potetoDefault: true, budget: "12k" }
      );
      report.assertToBe(200, put.status, "PUT settings status");
      report.assertToBe(true, put.body.potetoDefault, "PUT poteto default");
      report.assertToBe("12k", put.body.budget, "PUT budget");

      const readBack = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`
      );
      report.assertToBe(true, readBack.body.potetoDefault, "GET poteto default");
      report.assertToBe("12k", readBack.body.budget, "GET budget");

      const nullBody = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: "null",
        }
      );
      report.assertToBe(400, nullBody.status, "settings null body is 400");

      const stringBody = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify("not-an-object"),
        }
      );
      report.assertToBe(400, stringBody.status, "settings string body is 400");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          initial: initial.body,
          put: put.body,
          readBack: readBack.body,
          nullBody: nullBody.status,
          stringBody: stringBody.status,
        },
      });
    }
  );

  it("PUT /workflow/settings clears the budget when it receives null and preserves potetoDefault", async () => {
    const seeded = await putJson<Record<string, any>>(
      `${baseUrl}/workflow/settings`,
      { potetoDefault: true, budget: "12k" }
    );
    expect(seeded.status).toBe(200);
    expect(seeded.body.budget).toBe("12k");

    const cleared = await putJson<Record<string, any>>(
      `${baseUrl}/workflow/settings`,
      { budget: null }
    );
    const readBack = await request<Record<string, any>>(
      `${baseUrl}/workflow/settings`
    );
    expect(readBack.status).toBe(200);
    expect(readBack.body).toEqual({
      potetoDefault: true,
      restrictSubagentModels: false,
      checkpoint: {
        contextPercent: 50,
        triggerTurns: 10,
        repeatTurns: 10,
      },
      updatedAt: expect.any(Number),
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.budget).toBeUndefined();
    expect(cleared.body.potetoDefault).toBe(true);
  });

  it("WorkflowRoleService.setBudget(null) clears the persisted budget", async () => {
    const seeded = await putJson<Record<string, any>>(
      `${baseUrl}/workflow/settings`,
      { potetoDefault: true, budget: "12k" }
    );
    expect(seeded.status).toBe(200);
    expect(seeded.body.budget).toBe("12k");

    const clearedSnapshot = await roles.setBudget(null);
    const readBack = await request<Record<string, any>>(
      `${baseUrl}/workflow/settings`
    );
    expect(readBack.status).toBe(200);
    expect(readBack.body).toEqual({
      potetoDefault: true,
      restrictSubagentModels: false,
      checkpoint: {
        contextPercent: 50,
        triggerTurns: 10,
        repeatTurns: 10,
      },
      updatedAt: expect.any(Number),
    });
    expect(clearedSnapshot.budget).toBeUndefined();
  });
});
