import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { afterAll, beforeAll, describe, vi } from "vitest";

const allowedRoot = mkdtempSync(join(tmpdir(), "harness-saa-2867-ws-allowed-"));
const outsideRoot = mkdtempSync(join(tmpdir(), "harness-saa-2867-ws-outside-"));
const homeRoot = mkdtempSync(join(tmpdir(), "harness-saa-2867-ws-home-"));
const allowedChild = join(allowedRoot, "allowed-child");
mkdirSync(allowedChild, { recursive: true });

process.env.HARNESS__WORKSPACES__ROOTS = allowedRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = allowedRoot;
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
// Neutralize any token leaked by an earlier suite in this worker; this file
// exercises path containment, not auth.
process.env.HARNESS__AUTH__TOKEN = "";

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("SAA-2867 F-2 integration: POST /workspaces enforces the boot allowlist", () => {
  let reporter: any;
  let newReport: any;
  let submitReport: any;
  let removeDir: (directory: string) => Promise<void>;
  let helpers: typeof import("../../server/server-support");
  let server: any;

  beforeAll(async () => {
    const support = await import("../../../unit/core/tools/support");
    reporter = support.installReporter("integration-server-saa-2867-workspace-roots");
    newReport = support.newReport;
    submitReport = support.submitReport;
    removeDir = support.removeDir;
    helpers = await import("../../server/server-support");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir?.(allowedRoot);
    await removeDir?.(outsideRoot);
    await removeDir?.(homeRoot);
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
  });

  void itReportsOnFailure(
    "STEP-1 - a path inside HARNESS__WORKSPACES__ROOTS creates, an outside path and a protected root are 403",
    async () => {
      const report = newReport();
      server = await helpers.bootHarness({
        persistence: {
          adapter: "ram",
          alias: `saa-2867-workspace-roots-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [],
      });
      const baseUrl = helpers.serverUrl(server);

      const inside = await helpers.postJson<Record<string, any>>(
        `${baseUrl}/workspaces`,
        { path: allowedChild, title: "allowed" }
      );
      report.assertToBe(201, inside.status, "allowed path creates");
      report.assertToBe(
        "allowed",
        inside.body?.workspace?.title,
        "allowed workspace title"
      );

      const outside = await helpers.postJson(`${baseUrl}/workspaces`, {
        path: outsideRoot,
        title: "outside",
      });
      report.assertToBe(
        403,
        outside.status,
        "path outside the boot allowlist is 403"
      );

      const protectedRoot = await helpers.postJson(`${baseUrl}/workspaces`, {
        path: "/etc",
        title: "protected",
      });
      report.assertToBe(
        403,
        protectedRoot.status,
        "protected system root is 403"
      );

      const listed = await helpers.request<Array<Record<string, any>>>(
        `${baseUrl}/workspaces`
      );
      report.assertToBe(200, listed.status, "list after rejected creates");
      report.assertToBe(
        1,
        listed.body.length,
        "only the allowed workspace persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { inside: inside.body, listed: listed.body },
      });
    }
  );
});
