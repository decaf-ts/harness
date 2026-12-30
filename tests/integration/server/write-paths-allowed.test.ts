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
  bootHarness,
  boundPort,
  openSseStream,
  request,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-write-paths-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__CORS__ORIGINS = "https://allowed.example";

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: allowed write paths keep working", () => {
  const reporter = installReporter("integration-server-write-paths");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let sameOrigin = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1855-write-paths" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    sameOrigin = `http://127.0.0.1:${boundPort(server)}`;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  function jsonWrite(
    title: string,
    headers: Record<string, string>
  ): Promise<{ status: number; body: any; text: string }> {
    return request(`${baseUrl}/sessions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ title }),
    });
  }

  void itReportsOnFailure(
    "STEP 1 - same-origin, origin-less, and allowlisted origins may write JSON while a non-JSON same-origin write is a 415 and reads stay unchanged",
    async () => {
      const report = newReport();

      const sameOriginWrite = await jsonWrite("same-origin json", {
        origin: sameOrigin,
      });
      report.assertToBe(201, sameOriginWrite.status, "same-origin JSON write");

      const noOriginWrite = await jsonWrite("origin-less json", {});
      report.assertToBe(201, noOriginWrite.status, "origin-less JSON write");

      const allowlistedWrite = await jsonWrite("allowlisted origin json", {
        origin: "https://allowed.example",
      });
      report.assertToBe(201, allowlistedWrite.status, "allowlisted origin write");
      report.assertToBe(
        "allowlisted origin json",
        allowlistedWrite.body?.title,
        "allowlisted write body"
      );

      const formWrite = await request(`${baseUrl}/sessions`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: sameOrigin,
        },
        body: "title=form",
      });
      report.assertToBe(415, formWrite.status, "same-origin form write rejected");
      report.assertToContain(
        formWrite.text,
        "application/json",
        "form write rejection names the JSON requirement"
      );

      const list = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions`
      );
      report.assertToBe(200, list.status, "GET sessions status");
      report.assertToBe(3, list.body.length, "only the allowed writes persisted");

      const stream = await openSseStream(`${baseUrl}/sse/events/stream`);
      try {
        report.assertToBe(200, stream.response.status, "SSE GET status");
        report.assertToContain(
          stream.response.headers.get("content-type") ?? "",
          "text/event-stream",
          "SSE content type unchanged"
        );
      } finally {
        await stream.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sameOriginStatus: sameOriginWrite.status,
          noOriginStatus: noOriginWrite.status,
          allowlistedStatus: allowlistedWrite.status,
          formStatus: formWrite.status,
          sessions: list.body,
        },
      });
    }
  );
});
