import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TOKEN = "saa-2649-bearer-token";
process.env.HARNESS__AUTH__TOKEN = TOKEN;

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-saa-2649-auth-workspace-"));
const homeRoot = mkdtempSync(join(tmpdir(), "harness-saa-2649-auth-home-"));
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 40000, hookTimeout: 40000 });

describe("SAA-2649 integration: remote-method guard enforces the configured bearer token", () => {
  let reporter: any;
  let newReport: any;
  let submitReport: any;
  let removeDir: (directory: string) => Promise<void>;
  let helpers: typeof import("./server-support");
  let server: any;

  beforeAll(async () => {
    const support = await import("../../unit/core/tools/support");
    reporter = support.installReporter("integration-server-saa-2649-auth");
    newReport = support.newReport;
    submitReport = support.submitReport;
    removeDir = support.removeDir;
    helpers = await import("./server-support");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir?.(workspaceRoot);
    await removeDir?.(homeRoot);
  });

  void itReportsOnFailure(
    "STEP-1 - with HARNESS__AUTH__TOKEN configured, session remote methods reject missing or wrong bearers and accept the matching one",
    async () => {
      const report = newReport();
      server = await helpers.bootHarness({
        persistence: {
          adapter: "ram",
          alias: `saa-2649-auth-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [],
      });
      const baseUrl = helpers.serverUrl(server);

      const jsonHeaders = { "content-type": "application/json" };
      const withoutBearer = await helpers.request(`${baseUrl}/sessions`, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ title: "no bearer" }),
      });
      report.assertToBe(401, withoutBearer.status, "missing bearer status");
      // SAA-2867 F-1: the shared REST auth guard answers first, so the body is
      // the guard's JSON error envelope rather than the Nest exception body.
      report.assertToBe(
        401,
        withoutBearer.body?.statusCode,
        "missing bearer body statusCode"
      );
      report.assertToContain(
        withoutBearer.text,
        "bearer token",
        "missing bearer body names the required bearer token"
      );

      const wrongBearer = await helpers.request(`${baseUrl}/sessions`, {
        method: "POST",
        headers: { ...jsonHeaders, authorization: "Bearer not-the-token" },
        body: JSON.stringify({ title: "wrong bearer" }),
      });
      report.assertToBe(401, wrongBearer.status, "wrong bearer status");

      const bareToken = await helpers.request(`${baseUrl}/sessions`, {
        method: "POST",
        headers: { ...jsonHeaders, authorization: TOKEN },
        body: JSON.stringify({ title: "bare token" }),
      });
      report.assertToBe(401, bareToken.status, "non-bearer authorization is rejected");

      const listWithoutBearer = await helpers.request(`${baseUrl}/sessions`);
      report.assertToBe(401, listWithoutBearer.status, "unauthenticated list is rejected");

      const authorized = await helpers.request<Record<string, any>>(
        `${baseUrl}/sessions`,
        {
          method: "POST",
          headers: { ...jsonHeaders, authorization: `Bearer ${TOKEN}` },
          body: JSON.stringify({ title: "authorized" }),
        }
      );
      report.assertToBe(201, authorized.status, "matching bearer create status");
      report.assertToBeDefined(authorized.body?.sessionId, "authorized session id");

      const listed = await helpers.request<Array<Record<string, any>>>(
        `${baseUrl}/sessions`,
        { headers: { authorization: `Bearer ${TOKEN}` } }
      );
      report.assertToBe(200, listed.status, "matching bearer list status");
      report.assertToEqual(
        1,
        listed.body.length,
        "only the authorized create persisted a session"
      );
      report.assertToBe(
        authorized.body.sessionId,
        listed.body[0].sessionId,
        "listed session matches the authorized create"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          withoutBearer: withoutBearer.body,
          wrongBearer: wrongBearer.body,
          sessionId: authorized.body.sessionId,
        },
      });
    }
  );
});
