import "reflect-metadata";
import { Context } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  GENUI_PLUGIN,
  libGenuiAssets,
  libSessions,
  libSessionsApi,
} from "./genui-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-actions-"));
const assetRoot = mkdtempSync(join(tmpdir(), "harness-genui-assets-"));
const ASSET_BODY = "export const engine = 'probe';\n";
writeFileSync(join(assetRoot, "engine.js"), ASSET_BODY, "utf8");
writeFileSync(join(assetRoot, "notes.css"), "body { color: red; }\n", "utf8");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: genui action relay and engine asset route", () => {
  const reporter = installReporter("integration-server-genui-actions-assets");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let sessionId = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2028-genui-actions" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [GENUI_PLUGIN],
    });
    baseUrl = serverUrl(server);
    const assets = await libGenuiAssets();
    assets.configure(assetRoot, new Context());
    const created = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
      title: "genui action session",
    });
    sessionId = String(created.body.sessionId);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(assetRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - POST /genui/actions records a durable action event and enqueues the [genui-action] turn",
    async () => {
      const report = newReport();

      const response = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        sessionId,
        name: "submit",
        payload: { answer: 42, mode: "single" },
        specId: "spec-1",
        blockId: "block-1",
      });

      report.assertToBe(201, response.status, "action accepted status");
      report.assertToBe(true, response.body.accepted, "action accepted");
      report.assertToBe(sessionId, response.body.sessionId, "action echoes the session");
      report.assertToBe("submit", response.body.name, "action echoes the name");
      report.assertToBe("number", typeof response.body.queuedAt, "action receipt has queuedAt");

      const api = await libSessionsApi();
      await api.whenIdle(sessionId);
      report.assertToBe(undefined, api.failureOf(sessionId), "action turn completed without failure");

      const sessions = await libSessions();
      const history = await sessions.history(sessionId);
      const action = history.find((event) => event.type === "genui/action");
      report.assertToBeDefined(action, "durable genui/action event persisted");
      report.assertToBe("submit", action?.payload?.name, "action event name");
      report.assertToBe("plugin:@decaf-ts/harness-genui", action?.payload?.source, "action event provenance");
      report.assertToBe("spec-1", action?.payload?.specId, "action event spec id");
      report.assertToBe("block-1", action?.payload?.blockId, "action event block id");
      report.assertToEqual({ answer: 42, mode: "single" }, action?.payload?.payload, "action event payload");

      const userMessage = history.find(
        (event) =>
          event.type === "user/message" &&
          String(event.payload?.content ?? "").startsWith("[genui-action] submit")
      );
      report.assertToBeDefined(userMessage, "[genui-action] user message persisted");
      report.assertToContain(String(userMessage?.payload?.content ?? ""), '"answer": 42', "action payload reaches the model");

      const actionIndex = history.indexOf(action!);
      const userIndex = history.indexOf(userMessage!);
      report.assertToBe(true, actionIndex < userIndex, "action event precedes the queued turn");

      await submitReport(reporter, report, {
        status: response.status,
        data: { receipt: response.body, action: action?.payload },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the action relay rejects malformed bodies, unknown sessions and oversized payloads",
    async () => {
      const report = newReport();

      const missingSession = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        name: "submit",
        payload: {},
      });
      report.assertToBe(400, missingSession.status, "missing sessionId rejected");

      const missingName = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        sessionId,
        payload: {},
      });
      report.assertToBe(400, missingName.status, "missing name rejected");

      const badPayload = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        sessionId,
        name: "submit",
        payload: "not-an-object",
      });
      report.assertToBe(400, badPayload.status, "scalar payload rejected");

      const unknownSession = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        sessionId: "missing-session",
        name: "submit",
        payload: {},
      });
      report.assertToBe(404, unknownSession.status, "unknown session rejected");

      const oversized = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        sessionId,
        name: "submit",
        payload: { text: "x".repeat(17 * 1024) },
      });
      report.assertToBe(400, oversized.status, "oversized payload rejected");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          missingSession: missingSession.status,
          missingName: missingName.status,
          badPayload: badPayload.status,
          unknownSession: unknownSession.status,
          oversized: oversized.status,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - GET /genui/assets serves only flat JavaScript with nosniff, ETag and 304 revalidation",
    async () => {
      const report = newReport();

      const served = await fetch(`${baseUrl}/genui/assets/engine.js`);
      const body = await served.text();
      const etag = served.headers.get("etag");
      report.assertToBe(200, served.status, "allowed asset served");
      report.assertToBe(ASSET_BODY, body, "asset body served");
      report.assertToBe("text/javascript; charset=utf-8", served.headers.get("content-type"), "javascript content type");
      report.assertToBe("nosniff", served.headers.get("x-content-type-options"), "nosniff on the asset");
      report.assertToBe("no-cache", served.headers.get("cache-control"), "plain request is revalidated");
      report.assertToBeDefined(etag, "asset carries an ETag");
      report.assertToContain(etag ?? "", '"', "ETag is a quoted strong validator");

      const revalidated = await fetch(`${baseUrl}/genui/assets/engine.js`, {
        headers: { "if-none-match": etag ?? "" },
      });
      report.assertToBe(304, revalidated.status, "matching If-None-Match returns 304");

      const versioned = await fetch(`${baseUrl}/genui/assets/engine.js?rev=1`);
      report.assertToBe(200, versioned.status, "versioned asset served");
      report.assertToBe(
        "public, max-age=31536000, immutable",
        versioned.headers.get("cache-control"),
        "versioned asset is immutable"
      );

      const head = await fetch(`${baseUrl}/genui/assets/engine.js`, { method: "HEAD" });
      report.assertToBe(200, head.status, "HEAD returns headers");
      report.assertToBe("nosniff", head.headers.get("x-content-type-options"), "HEAD carries nosniff");
      report.assertToBeDefined(head.headers.get("etag"), "HEAD carries ETag");
      report.assertToBe(
        "text/javascript; charset=utf-8",
        head.headers.get("content-type"),
        "HEAD carries the content type"
      );

      const traversal = await fetch(
        `${baseUrl}/genui/assets/${encodeURIComponent("../../etc/passwd.js")}`
      );
      report.assertToBe(404, traversal.status, "path traversal rejected");

      const nonJs = await fetch(`${baseUrl}/genui/assets/notes.css`);
      report.assertToBe(404, nonJs.status, "non-javascript asset rejected");

      const missing = await fetch(`${baseUrl}/genui/assets/missing.js`);
      report.assertToBe(404, missing.status, "missing asset rejected");

      await submitReport(reporter, report, {
        status: 200,
        data: { etag, contentType: served.headers.get("content-type") },
      });
    }
  );
});
