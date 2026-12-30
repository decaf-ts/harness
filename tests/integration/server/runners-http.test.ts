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
import { afterAll, beforeAll, describe, vi } from "vitest";

const RUNNERS_PLUGIN = "@decaf-ts/harness-runners";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-runners-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-runners-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface AuthView {
  state: string;
  required: Array<{ provider: string; key: string }>;
  present: string[];
  missing: string[];
}

interface RunnerView {
  id: string;
  label: string;
  description: string | null;
  capabilities: string[];
  order: number | null;
  pluginId: string | null;
  plugin: {
    installed: boolean;
    id: string | null;
    name: string | null;
    enabled: boolean;
    error: string | null;
  };
  health: { state: string; reasons: string[] };
  auth: AuthView;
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

describe("harness server integration: runner health, auth, register, and assignment", () => {
  const reporter = installReporter("integration-server-runners-http");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3885-runners-http" },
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
    "STEP 1 - GET /runners lists every agentRunner contribution sorted by order then id, native healthy and not-required under mock",
    async () => {
      const report = newReport();
      const response = await request<RunnerCatalogView>(`${baseUrl}/runners`);

      report.assertToBe(200, response.status, "catalog status");
      report.assertToBe(
        "number",
        typeof response.body.catalogRevision,
        "catalogRevision is a number"
      );
      report.assertToBe(null, response.body.assignedRunnerId, "no assignment yet");
      report.assertToEqual(
        ["native", "opencode", "claude-code", "codex"],
        response.body.runners.map((runner) => runner.id),
        "runner ids sorted by order"
      );

      const native = viewById(response.body, "native");
      report.assertToBe("Native", native.label, "native label");
      report.assertToContain(native.capabilities, "llm", "native llm capability");
      report.assertToBe(10, native.order, "native order");
      report.assertToBe("runners", native.pluginId, "native owning plugin");
      report.assertToBe(true, native.plugin.installed, "native plugin installed");
      report.assertToBe(
        RUNNERS_PLUGIN,
        native.plugin.name,
        "native plugin package name"
      );
      report.assertToBe(true, native.plugin.enabled, "native plugin enabled");
      report.assertToBe(null, native.plugin.error, "native plugin error");
      report.assertToEqual(
        { state: "healthy", reasons: [] },
        native.health,
        "native health under mock"
      );
      report.assertToEqual(
        {
          state: "not-required",
          required: [],
          present: [],
          missing: [],
        },
        native.auth,
        "native auth under mock"
      );
      report.assertToEqual(
        { registered: false, registeredAt: null },
        native.registration,
        "native not registered yet"
      );

      await submitReport(reporter, report, {
        status: response.status,
        data: response.body,
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - POST /runners/native/register returns 201 and re-registering keeps registeredAt",
    async () => {
      const report = newReport();
      const first = await postJson<RunnerView>(
        `${baseUrl}/runners/native/register`,
        {}
      );
      report.assertToBe(201, first.status, "register status");
      report.assertToBe(true, first.body.registration.registered, "registered");
      report.assertToBe(
        "string",
        typeof first.body.registration.registeredAt,
        "registeredAt is a timestamp"
      );
      const registeredAt = first.body.registration.registeredAt as string;

      const second = await postJson<RunnerView>(
        `${baseUrl}/runners/native/register`,
        {}
      );
      report.assertToBe(201, second.status, "re-register status");
      report.assertToEqual(
        registeredAt,
        second.body.registration.registeredAt,
        "re-register keeps the original registeredAt"
      );

      const listed = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToEqual(
        registeredAt,
        viewById(listed.body, "native").registration.registeredAt,
        "GET reflects the registration"
      );

      await submitReport(reporter, report, {
        status: first.status,
        data: { first: first.body, second: second.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - register and assign reject an unknown runner with 404",
    async () => {
      const report = newReport();
      const register = await postJson<Record<string, any>>(
        `${baseUrl}/runners/does-not-exist/register`,
        {}
      );
      report.assertToBe(404, register.status, "unknown register status");
      report.assertToBe(404, register.body.status, "unknown register envelope status");

      const assign = await putJson<Record<string, any>>(
        `${baseUrl}/runners/does-not-exist/assignment`,
        { assigned: true }
      );
      report.assertToBe(404, assign.status, "unknown assignment status");
      report.assertToBe(404, assign.body.status, "unknown assignment envelope status");

      await submitReport(reporter, report, {
        status: register.status,
        data: { register: register.body, assign: assign.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - assigning an unregistered runner returns 409 RunnerNotRegisteredError",
    async () => {
      const report = newReport();
      const response = await putJson<Record<string, any>>(
        `${baseUrl}/runners/opencode/assignment`,
        { assigned: true }
      );
      report.assertToBe(409, response.status, "unregistered assignment status");
      report.assertToBe(409, response.body.status, "envelope status");
      report.assertToBe("PUT", response.body.method, "envelope method");
      report.assertToContain(
        response.body.path,
        "/runners/opencode/assignment",
        "envelope path"
      );
      report.assertToBe(
        "string",
        typeof response.body.timestamp,
        "envelope timestamp"
      );

      const listed = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToBe(null, 
        listed.body.assignedRunnerId,
        "failed assignment did not persist"
      );

      await submitReport(reporter, report, {
        status: response.status,
        data: response.body,
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a non-boolean assignment body is rejected with 400 before touching state",
    async () => {
      const report = newReport();
      const badBoolean = await putJson<Record<string, any>>(
        `${baseUrl}/runners/native/assignment`,
        { assigned: "yes" }
      );
      report.assertToBe(400, badBoolean.status, "non-boolean assignment status");
      report.assertToBe(400, badBoolean.body.status, "envelope status");

      const arrayBody = await putJson<Record<string, any>>(
        `${baseUrl}/runners/native/assignment`,
        [true]
      );
      report.assertToBe(400, arrayBody.status, "array body status");

      const listed = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToBe(null, listed.body.assignedRunnerId, "no assignment persisted");

      await submitReport(reporter, report, {
        status: badBoolean.status,
        data: { badBoolean: badBoolean.body, arrayBody: arrayBody.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - PUT /runners/native/assignment defaults to true, assigns globally, and unassigns",
    async () => {
      const report = newReport();
      const assigned = await putJson<RunnerView>(
        `${baseUrl}/runners/native/assignment`,
        {}
      );
      report.assertToBe(200, assigned.status, "assign status");
      report.assertToBe(true, assigned.body.assignment.assigned, "runner assigned");
      report.assertToBe(
        "string",
        typeof assigned.body.assignment.assignedAt,
        "assignedAt recorded"
      );

      const listed = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToBe(
        "native",
        listed.body.assignedRunnerId,
        "global assignedRunnerId"
      );
      report.assertToBe(
        true,
        viewById(listed.body, "native").assignment.assigned,
        "catalog marks native assigned"
      );

      const cleared = await putJson<RunnerView>(
        `${baseUrl}/runners/native/assignment`,
        { assigned: false }
      );
      report.assertToBe(200, cleared.status, "unassign status");
      report.assertToBe(false, cleared.body.assignment.assigned, "runner unassigned");

      const after = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToBe(null, after.body.assignedRunnerId, "assignment cleared");

      await submitReport(reporter, report, {
        status: assigned.status,
        data: { assigned: assigned.body, cleared: cleared.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - disabling the runners plugin unwinds its agentRunner contributions so GET /runners is honestly empty",
    async () => {
      const report = newReport();
      const disabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(RUNNERS_PLUGIN)}/disable`,
        {}
      );
      report.assertToBe(201, disabled.status, "disable status");
      report.assertToBe(false, disabled.body.enabled, "plugin disabled");

      const absent = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToBe(200, absent.status, "catalog status while disabled");
      report.assertToEqual(
        [],
        absent.body.runners,
        "catalog holds no fabricated runner rows when its owning plugin is disabled"
      );

      const reenabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(RUNNERS_PLUGIN)}/enable`,
        {}
      );
      report.assertToBe(201, reenabled.status, "re-enable status");
      report.assertToBe(true, reenabled.body.enabled, "plugin re-enabled");

      const restored = await request<RunnerCatalogView>(`${baseUrl}/runners`);
      report.assertToEqual(
        ["native", "opencode", "claude-code", "codex"],
        restored.body.runners.map((runner) => runner.id),
        "runner contributions return when the plugin is re-enabled"
      );

      await submitReport(reporter, report, {
        status: disabled.status,
        data: { absent: absent.body, restored: restored.body },
      });
    }
  );
});
