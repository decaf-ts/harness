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
import {
  putJson,
  request,
  serverUrl,
} from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ai-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ai-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
// a provider is listed only when it has a key
process.env.DEEPSEEK_API_KEY = "fixture-key";
process.env.OPENAI_API_KEY = "fixture-key";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

jest.setTimeout(90000);

interface ProviderView {
  id: string;
  models: string[];
  [key: string]: any;
}

interface RoutingView {
  configured: boolean;
  plan: Record<string, any>;
  reason?: string;
}

describe("harness server integration: AI providers and routing", () => {
  const reporter = installReporter("integration-server-ai-providers-routing");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3537-ai-routing" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - GET /ai/providers lists deepseek, mock, and the built-in openai provider",
    async () => {
      const report = newReport();
      const response = await request<ProviderView[]>(
        `${baseUrl}/ai/providers`
      );
      report.assertToBe(200, response.status, "providers status");
      report.assertToBe(true, Array.isArray(response.body), "providers array");
      const ids = response.body.map((entry) => entry.id).sort();
      report.assertToContain(ids, "deepseek", "deepseek provider listed");
      report.assertToContain(ids, "mock", "mock provider listed");
      report.assertToContain(ids, "openai", "openai provider listed");
      for (const provider of response.body) {
        if (provider.id === "custom") {
          report.assertToBe(
            true,
            Array.isArray(provider.models) && provider.models.length === 0,
            "custom exposes no catalogue models when unconfigured"
          );
          continue;
        }
        report.assertToBe(
          true,
          Array.isArray(provider.models) && provider.models.length > 0,
          `${provider.id} exposes at least one model`
        );
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { providers: response.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - GET /ai/routing reports not-configured without a primary policy and never 500s",
    async () => {
      const report = newReport();
      const response = await request<RoutingView>(`${baseUrl}/ai/routing`);
      report.assertToBe(200, response.status, "routing status without policy");
      report.assertToBe(false, response.body.configured, "routing not configured");
      report.assertToBe("object", typeof response.body.plan, "routing plan object");
      await submitReport(reporter, report, {
        status: 200,
        data: response.body,
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - PUT /ai/routing with a primary policy returns a resolved plan",
    async () => {
      const report = newReport();
      const response = await putJson<RoutingView>(`${baseUrl}/ai/routing`, {
        policy: { primary: { provider: "mock" } },
      });
      report.assertToBe(200, response.status, "routing put status");
      report.assertToBe(true, response.body.configured, "routing configured");
      report.assertToBe(
        "mock",
        response.body.plan.primary?.provider,
        "primary provider"
      );
      report.assertToBe(
        "mock-model",
        response.body.plan.primary?.model,
        "primary model falls back to the provider default"
      );
      report.assertToBe(
        "primary",
        response.body.plan.primary?.role,
        "primary role"
      );

      const direct = await putJson<RoutingView>(`${baseUrl}/ai/routing`, {
        primary: { provider: "mock", model: "custom-model" },
      });
      report.assertToBe(200, direct.status, "direct policy put status");
      report.assertToBe(true, direct.body.configured, "direct policy configured");
      report.assertToBe(
        "custom-model",
        direct.body.plan.primary?.model,
        "direct policy model"
      );

      const readBack = await request<RoutingView>(`${baseUrl}/ai/routing`);
      report.assertToBe(200, readBack.status, "routing read-back status");
      report.assertToBe(true, readBack.body.configured, "routing read-back configured");
      report.assertToBe(
        "custom-model",
        readBack.body.plan.primary?.model,
        "routing read-back model"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { put: response.body, direct: direct.body, readBack: readBack.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - invalid routing bodies return 400",
    async () => {
      const report = newReport();
      const nullBody = await request(`${baseUrl}/ai/routing`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "null",
      });
      report.assertToBe(400, nullBody.status, "null routing body is 400");

      const malformed = await request(`${baseUrl}/ai/routing`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{",
      });
      report.assertToBe(400, malformed.status, "malformed routing JSON is 400");

      await submitReport(reporter, report, {
        status: nullBody.status,
        data: { nullBody: nullBody.body, malformed: malformed.body },
      });
    }
  );

  it.failing(
    "KNOWN DEFECT ai.controller.ts:56 - a structurally invalid routing policy must be rejected with 400",
    async () => {
      const response = await putJson(`${baseUrl}/ai/routing`, {
        policy: { primary: "mock" },
      });
      expect(response.status).toBe(400);
    }
  );
});
