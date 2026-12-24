/**
 * @module harness/tests/integration/server/sse-cors-preflight.test
 * @summary Regression coverage for the middleware order in
 * `bootstrapHarnessServer`: the CORS middleware must answer a cross-origin
 * preflight before the auth guards run, on the REST surface and on the live
 * event streams alike. The browser blocks an authenticated SSE fetch when its
 * `OPTIONS` preflight gets `401` without `Access-Control-Allow-Origin`, and the
 * stream guard used to answer exactly that while the REST guard carried its own
 * `OPTIONS` bypass.
 *
 * Boots the real compiled harness from `lib/esm` with a bearer token and one
 * allowed origin, so both the ordering and the auth enforcement are real.
 */

import "reflect-metadata";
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
import { serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const CORS_ORIGIN = "http://127.0.0.1:4210";
const AUTH_TOKEN = "s3cret-preflight-token";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-preflight-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-preflight-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = CORS_ORIGIN;
process.env.HARNESS__AUTH__TOKEN = AUTH_TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: CORS preflight ordering", () => {
  const reporter = installReporter("integration-server-sse-cors-preflight");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "sse-cors-preflight" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the CORS middleware answers the preflight of a live event stream before auth runs",
    async () => {
      const report = newReport();

      const preflight = await fetch(`${baseUrl}/sse/catalog/stream`, {
        method: "OPTIONS",
        headers: {
          origin: CORS_ORIGIN,
          "access-control-request-method": "GET",
          "access-control-request-headers": "authorization",
        },
      });
      report.assertToBe(204, preflight.status, "stream preflight status");
      report.assertToBe(
        CORS_ORIGIN,
        preflight.headers.get("access-control-allow-origin"),
        "stream preflight access-control-allow-origin"
      );

      const restPreflight = await fetch(`${baseUrl}/sessions`, {
        method: "OPTIONS",
        headers: {
          origin: CORS_ORIGIN,
          "access-control-request-method": "POST",
          "access-control-request-headers": "authorization,content-type",
        },
      });
      report.assertToBe(204, restPreflight.status, "REST preflight status");
      report.assertToBe(
        CORS_ORIGIN,
        restPreflight.headers.get("access-control-allow-origin"),
        "REST preflight access-control-allow-origin"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          streamPreflight: preflight.status,
          restPreflight: restPreflight.status,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the authenticated request after the preflight is still gated",
    async () => {
      const report = newReport();

      const unauthenticated = await fetch(`${baseUrl}/sse/catalog/stream`, {
        headers: { origin: CORS_ORIGIN },
      });
      report.assertToBe(
        401,
        unauthenticated.status,
        "stream without a bearer is rejected"
      );
      await unauthenticated.body?.cancel();

      const restUnauthenticated = await fetch(`${baseUrl}/sessions`, {
        headers: { origin: CORS_ORIGIN },
      });
      report.assertToBe(
        401,
        restUnauthenticated.status,
        "REST without a bearer is rejected"
      );

      const authenticated = await fetch(`${baseUrl}/sessions`, {
        headers: {
          origin: CORS_ORIGIN,
          authorization: `Bearer ${AUTH_TOKEN}`,
        },
      });
      report.assertToBe(200, authenticated.status, "REST with a bearer");
      report.assertToBe(
        CORS_ORIGIN,
        authenticated.headers.get("access-control-allow-origin"),
        "authenticated REST keeps access-control-allow-origin"
      );
      await authenticated.body?.cancel();

      await submitReport(reporter, report, {
        status: 200,
        data: {
          unauthenticated: unauthenticated.status,
          restUnauthenticated: restUnauthenticated.status,
          authenticated: authenticated.status,
        },
      });
    }
  );
});
