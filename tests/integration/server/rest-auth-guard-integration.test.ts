import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TOKEN = "saa-2869-rest-bearer-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-saa-2869-rest-ws-"));
const homeRoot = mkdtempSync(join(tmpdir(), "harness-saa-2869-rest-home-"));
const createRoot = join(workspaceRoot, "created-workspace");
mkdirSync(createRoot, { recursive: true });

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
// Boot allowlist contains only the workspace root, so the pre-existing default
// roots (home, tmpdir) cannot mask the F-1 assertions.
delete process.env.HARNESS__WORKSPACES__ROOTS;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("SAA-2867 F-1 integration: REST auth guard protects every non-stream route", () => {
  let reporter: any;
  let newReport: any;
  let submitReport: any;
  let removeDir: (directory: string) => Promise<void>;
  let helpers: typeof import("./server-support");
  let server: any;

  beforeAll(async () => {
    const support = await import("../../unit/core/tools/support");
    reporter = support.installReporter("integration-server-saa-2867-rest-auth");
    newReport = support.newReport;
    submitReport = support.submitReport;
    removeDir = support.removeDir;
    helpers = await import("./server-support");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir?.(workspaceRoot);
    await removeDir?.(homeRoot);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  void itReportsOnFailure(
    "STEP-1 - GET /plugins and POST /workspaces require the configured bearer token",
    async () => {
      const report = newReport();
      server = await helpers.bootHarness({
        persistence: {
          adapter: "ram",
          alias: `saa-2867-rest-auth-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [],
      });
      const baseUrl = helpers.serverUrl(server);
      const jsonHeaders = { "content-type": "application/json" };
      const bearer = { authorization: `Bearer ${TOKEN}` };

      const pluginsWithoutBearer = await helpers.request(`${baseUrl}/plugins`);
      report.assertToBe(
        401,
        pluginsWithoutBearer.status,
        "GET /plugins without bearer is rejected"
      );

      const pluginsWrongBearer = await helpers.request(`${baseUrl}/plugins`, {
        headers: { authorization: "Bearer not-the-token" },
      });
      report.assertToBe(
        401,
        pluginsWrongBearer.status,
        "GET /plugins with a wrong bearer is rejected"
      );

      const createWithoutBearer = await helpers.request(
        `${baseUrl}/workspaces`,
        {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify({ path: createRoot, title: "no bearer" }),
        }
      );
      report.assertToBe(
        401,
        createWithoutBearer.status,
        "POST /workspaces without bearer is rejected"
      );

      const pluginsWithBearer = await helpers.request<Record<string, any>>(
        `${baseUrl}/plugins`,
        { headers: bearer }
      );
      report.assertToBe(
        200,
        pluginsWithBearer.status,
        "GET /plugins with the matching bearer succeeds"
      );

      const createWithBearer = await helpers.request<Record<string, any>>(
        `${baseUrl}/workspaces`,
        {
          method: "POST",
          headers: { ...jsonHeaders, ...bearer },
          body: JSON.stringify({ path: createRoot, title: "authorized" }),
        }
      );
      report.assertToBe(
        201,
        createWithBearer.status,
        "POST /workspaces with the matching bearer creates"
      );
      report.assertToBe(
        "authorized",
        createWithBearer.body?.workspace?.title,
        "authorized create persisted the workspace"
      );

      const listWithBearer = await helpers.request<Array<Record<string, any>>>(
        `${baseUrl}/workspaces`,
        { headers: bearer }
      );
      report.assertToBe(200, listWithBearer.status, "GET /workspaces with bearer");
      report.assertToBe(
        1,
        listWithBearer.body.length,
        "only the authorized create persisted a workspace"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          pluginsWithBearer: pluginsWithBearer.body,
          workspace: createWithBearer.body?.workspace,
        },
      });
    }
  );
});
