import "reflect-metadata";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { bootHarness, boundPort, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

delete process.env.HARNESS__GUARD;
delete process.env.HARNESS__GUARD__MODE;
delete process.env.HARNESS__CORS__ORIGINS;

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-cors-workspace-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

interface RawResponse {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
}

/**
 * Performs a request through `node:http` so the test controls the `Host`
 * header explicitly instead of letting `fetch` derive it from the URL.
 */
function rawRequest(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  } = {}
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      url,
      { method: options.method ?? "GET", headers: options.headers },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            text: Buffer.concat(chunks).toString("utf8"),
          })
        );
      }
    );
    outgoing.on("error", reject);
    if (options.body) outgoing.write(options.body);
    outgoing.end();
  });
}

describe("harness server integration: CORS and Host lockdown", () => {
  const reporter = installReporter("integration-server-cors-host");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let loopbackHost = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1830-cors-host" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    loopbackHost = `127.0.0.1:${boundPort(server)}`;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - a foreign Origin write is rejected before routing and creates nothing while preflight leaks no CORS headers",
    async () => {
      const report = newReport();
      const origin = "https://evil.example";

      const before = await rawRequest(`${baseUrl}/sessions`, {
        headers: { host: loopbackHost },
      });
      const beforeSessions = JSON.parse(before.text || "[]") as Array<
        Record<string, any>
      >;

      const write = await rawRequest(`${baseUrl}/sessions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          host: loopbackHost,
        },
        body: JSON.stringify({ title: "cross-origin write" }),
      });
      report.assertToBe(
        403,
        write.status,
        "cross-origin write rejected before routing"
      );
      report.assertToContain(
        write.text,
        "Forbidden Origin header",
        "cross-origin write rejection body"
      );
      report.assertToBe(
        undefined,
        write.headers["access-control-allow-origin"],
        "cross-origin write has no access-control-allow-origin"
      );
      report.assertToBe(
        undefined,
        write.headers["access-control-allow-credentials"],
        "cross-origin write has no access-control-allow-credentials"
      );

      const after = await rawRequest(`${baseUrl}/sessions`, {
        headers: { host: loopbackHost },
      });
      const afterSessions = JSON.parse(after.text || "[]") as Array<
        Record<string, any>
      >;
      report.assertToBe(
        beforeSessions.length,
        afterSessions.length,
        "cross-origin write created no session"
      );
      report.assertToBe(
        false,
        afterSessions.some((session) => session.title === "cross-origin write"),
        "cross-origin session title absent"
      );

      const preflight = await rawRequest(`${baseUrl}/sessions`, {
        method: "OPTIONS",
        headers: {
          origin,
          host: loopbackHost,
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
        },
      });
      report.assertToBe(
        undefined,
        preflight.headers["access-control-allow-origin"],
        "preflight has no access-control-allow-origin"
      );
      report.assertToBe(
        undefined,
        preflight.headers["access-control-allow-credentials"],
        "preflight has no access-control-allow-credentials"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          writeStatus: write.status,
          writeHeaders: write.headers,
          preflightStatus: preflight.status,
          preflightHeaders: preflight.headers,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a foreign Host is rejected with 403 before a controller or SSE route",
    async () => {
      const report = newReport();
      const foreignHost = `evil.example:${boundPort(server)}`;

      const controller = await rawRequest(`${baseUrl}/sessions`, {
        headers: { host: foreignHost },
      });
      report.assertToBe(403, controller.status, "foreign Host on controller");
      report.assertToContain(
        controller.text,
        "Forbidden Host header",
        "controller rejection body"
      );

      const sse = await rawRequest(`${baseUrl}/sse/events/stream`, {
        headers: { host: foreignHost, accept: "text/event-stream" },
      });
      report.assertToBe(403, sse.status, "foreign Host on SSE route");
      report.assertToContain(
        sse.text,
        "Forbidden Host header",
        "SSE rejection body"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          controllerStatus: controller.status,
          sseStatus: sse.status,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - loopback Host values with the bound port are accepted",
    async () => {
      const report = newReport();

      for (const hostname of ["127.0.0.1", "localhost"]) {
        const response = await rawRequest(`${baseUrl}/sessions`, {
          headers: { host: `${hostname}:${boundPort(server)}` },
        });
        report.assertToBe(200, response.status, `${hostname} Host accepted`);
      }

      await submitReport(reporter, report, { status: 200, data: { baseUrl } });
    }
  );
});
