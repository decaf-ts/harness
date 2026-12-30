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
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const RUNNERS_PLUGIN = "@decaf-ts/harness-runners";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-runners-creds-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-runners-creds-home-"));

process.env.HARNESS__LLM__PROVIDER = "deepseek";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.DEEPSEEK_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.HARNESS__LLM__API_KEY;
delete process.env.LLM__API_KEY;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface RunnerView {
  id: string;
  health: { state: string; reasons: string[] };
  auth: {
    state: string;
    required: Array<{ provider: string; key: string }>;
    present: string[];
    missing: string[];
  };
  registration: { registered: boolean; registeredAt: string | null };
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

describe("harness server integration: runner credential requirements", () => {
  const reporter = installReporter("integration-server-runners-missing-credentials");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3885-runners-creds" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [RUNNERS_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - without the deepseek key the native runner is degraded, reports the missing credential, and registration is refused with 409",
    async () => {
      const report = newReport();
      const catalog = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToBe(200, catalog.status, "catalog status");

      const native = viewById(catalog.body, "native");
      report.assertToBe("degraded", native.health.state, "native health degraded");
      report.assertToContain(
        native.health.reasons.join(" "),
        "missing credentials",
        "health reason names missing credentials"
      );
      report.assertToBe("missing", native.auth.state, "native auth missing");
      report.assertToEqual(
        [{ provider: "deepseek", key: "DEEPSEEK_API_KEY" }],
        native.auth.required,
        "deepseek requires DEEPSEEK_API_KEY"
      );
      report.assertToContain(
        native.auth.missing,
        "DEEPSEEK_API_KEY",
        "missing names DEEPSEEK_API_KEY"
      );
      report.assertToEqual([], native.auth.present, "nothing present");

      const register = await postJson<Record<string, any>>(
        `${baseUrl}/runners/native/register`,
        {}
      );
      report.assertToBe(409, register.status, "register without credentials status");
      report.assertToBe(409, register.body.status, "error envelope status");
      report.assertToBe("POST", register.body.method, "error envelope method");
      report.assertToContain(
        register.body.path,
        "/runners/native/register",
        "error envelope path"
      );
      report.assertToBe(
        "string",
        typeof register.body.timestamp,
        "error envelope timestamp"
      );

      await submitReport(reporter, report, {
        status: catalog.status,
        data: { catalog: catalog.body, register: register.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - an organization credential binding satisfies the requirement, flips native healthy, and unblocks registration",
    async () => {
      const report = newReport();
      const binding = await postJson<Record<string, any>>(
        `${baseUrl}/credentials`,
        {
          key: "DEEPSEEK_API_KEY",
          secretRef: "secretRef:DEEPSEEK_API_KEY",
          provider: "deepseek",
        }
      );
      report.assertToBe(201, binding.status, "credential binding status");

      const catalog = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      const native = viewById(catalog.body, "native");
      report.assertToBe("authenticated", native.auth.state, "native authenticated");
      report.assertToContain(
        native.auth.present,
        "DEEPSEEK_API_KEY",
        "present names the bound credential"
      );
      report.assertToEqual([], native.auth.missing, "nothing missing");
      report.assertToBe("healthy", native.health.state, "native healthy again");

      const register = await postJson<RunnerView>(
        `${baseUrl}/runners/native/register`,
        {}
      );
      report.assertToBe(201, register.status, "register with credentials status");
      report.assertToBe(true, register.body.registration.registered, "registered");

      await submitReport(reporter, report, {
        status: binding.status,
        data: { binding: binding.body, catalog: catalog.body, register: register.body },
      });
    }
  );
});
