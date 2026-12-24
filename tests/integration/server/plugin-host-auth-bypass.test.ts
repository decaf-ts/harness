/**
 * @module harness/tests/integration/server/plugin-host-auth-bypass.test
 * @summary Regression coverage for the SAA-3590 /host authentication bypass.
 * The REST guard deliberately exempts the `/host` surface and hands it to the
 * host controllers, so a plugin `registerRoute` mounted under `/host` used to
 * answer before Nest with no authentication at all. The plugin HTTP registry
 * now authenticates every reserved-prefix request itself.
 *
 * This boots the real compiled harness server with a bearer token configured
 * and one fixture plugin that registers `/host/plugin-auth-probe`; the
 * assertions are about the live HTTP surface, not a mocked middleware.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { PLUGIN_FIXTURES_ROOT } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const FIXTURE_PLUGIN = "harness-http-lifecycle-fixture";
const TOKEN = "saa-3590-plugin-host-auth-token";
const HOST_PROBE_PATH = "/host/plugin-auth-probe";
const HOST_PROBE_REPLY = "HOST PROBE OK";
const PLAIN_ROUTE_PATH = "/http-lifecycle/plain";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-saa-3590-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-saa-3590-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: plugin /host auth (SAA-3590)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3590-plugin-host-auth" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [FIXTURE_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("401s an unauthenticated plugin route under /host and never returns the handler reply", async () => {
    const denied = await request(`${baseUrl}${HOST_PROBE_PATH}`);
    expect([401, 403]).toContain(denied.status);
    expect(denied.text).not.toContain(HOST_PROBE_REPLY);
  });

  it("serves the /host plugin route with the configured bearer token", async () => {
    const allowed = await request(`${baseUrl}${HOST_PROBE_PATH}`, {
      headers: bearer,
    });
    expect(allowed.status).toBe(200);
    expect(allowed.text.trim()).toBe(HOST_PROBE_REPLY);
  });

  it("401s an unauthenticated non-reserved plugin route", async () => {
    const denied = await request(`${baseUrl}${PLAIN_ROUTE_PATH}`);
    expect(denied.status).toBe(401);
    expect(denied.text).not.toContain("PLAIN ROUTE OK");

    const allowed = await request(`${baseUrl}${PLAIN_ROUTE_PATH}`, {
      headers: bearer,
    });
    expect(allowed.status).toBe(200);
    expect(allowed.text.trim()).toBe("PLAIN ROUTE OK");
  });
});
