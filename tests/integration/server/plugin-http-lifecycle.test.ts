/**
 * @module harness/tests/integration/server/plugin-http-lifecycle.test
 * @summary Regression coverage for the SAA-3565 loader HTTP lifecycle against
 * the real compiled harness server. One fixture plugin registers a Nest
 * controller at boot through `ctx.registerController` and a plain
 * `ctx.registerRoute` descriptor. Disabling the plugin must make both answer
 * 404 on the very next request, enabling it must restore both with no process
 * restart, and the plugin's own id/name must be the one the UI toggles.
 *
 * Booting from `lib/esm` mirrors production: the pre-router
 * `PluginHttpRegistry` middleware and the live `PluginLoaderService.isEnabled`
 * state are the real ones, not a stand-in.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { PLUGIN_FIXTURES_ROOT } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const FIXTURE_PLUGIN = "harness-http-lifecycle-fixture";
const CONTROLLER_PATH = "/http-lifecycle/controller";
const ROUTE_PATH = "/http-lifecycle/plain";
const CORS_ORIGIN = "http://127.0.0.1:4417";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-http-lifecycle-ws-"));
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-http-lifecycle-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
// SAA-3570: configure an allowed cross-origin so the CORS ordering regression
// (plugin registerRoute responses bypassing `enableCors`) is observable.
process.env.HARNESS__CORS__ORIGINS = CORS_ORIGIN;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: plugin HTTP lifecycle (SAA-3565)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3565-http-lifecycle" },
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
  });

  async function toggle(action: "enable" | "disable") {
    return postJson(
      `${baseUrl}/plugins/${encodeURIComponent(FIXTURE_PLUGIN)}/${action}`
    );
  }

  it("applies the configured CORS origin to a registerRoute response like a controller route", async () => {
    // SAA-3570 regression for the D-P6-E defect: the registry middleware must
    // be mounted after `enableCors` so runtime plugin routes carry the same
    // `Access-Control-Allow-Origin` a Nest controller route does. A plain
    // `registerRoute` descriptor answers from the pre-router middleware, so a
    // wrong mount order shows up here as a missing header.
    const routeResponse = await fetch(`${baseUrl}${ROUTE_PATH}`, {
      headers: { origin: CORS_ORIGIN },
    });
    expect(routeResponse.status).toBe(200);
    expect((await routeResponse.text()).trim()).toBe("PLAIN ROUTE OK");
    expect(routeResponse.headers.get("access-control-allow-origin")).toBe(
      CORS_ORIGIN
    );

    const controllerResponse = await fetch(`${baseUrl}${CONTROLLER_PATH}`, {
      headers: { origin: CORS_ORIGIN },
    });
    expect(controllerResponse.status).toBe(200);
    expect(
      controllerResponse.headers.get("access-control-allow-origin")
    ).toBe(CORS_ORIGIN);
  });

  it("404s a boot controller immediately on disable and restores it on enable without a restart", async () => {
    // Boot state: the fixture activated at boot and both surfaces answer.
    const bootController = await request(`${baseUrl}${CONTROLLER_PATH}`);
    expect(bootController.status).toBe(200);
    expect((bootController.body as { reply?: string }).reply).toBe(
      "CONTROLLER OK"
    );

    const bootRoute = await request(`${baseUrl}${ROUTE_PATH}`);
    expect(bootRoute.status).toBe(200);
    expect(bootRoute.text.trim()).toBe("PLAIN ROUTE OK");

    // Disable through the real endpoint the UI switch calls.
    const disabled = await toggle("disable");
    expect(disabled.status).toBe(201);
    expect((disabled.body as { enabled?: boolean }).enabled).toBe(false);

    // The very next request to the boot controller must 404, proving the gate
    // consults live loader state instead of a boot snapshot.
    const controllerAfterDisable = await request(`${baseUrl}${CONTROLLER_PATH}`);
    expect(controllerAfterDisable.status).toBe(404);
    const routeAfterDisable = await request(`${baseUrl}${ROUTE_PATH}`);
    expect(routeAfterDisable.status).toBe(404);

    // Unrelated harness routes keep working; the gate is scoped to the plugin.
    const pluginsList = await request(`${baseUrl}/plugins`);
    expect(pluginsList.status).toBe(200);

    // Re-enable on the same server process: both surfaces answer again.
    const enabled = await toggle("enable");
    expect(enabled.status).toBe(201);
    expect((enabled.body as { enabled?: boolean }).enabled).toBe(true);

    const controllerAfterEnable = await request(`${baseUrl}${CONTROLLER_PATH}`);
    expect(controllerAfterEnable.status).toBe(200);
    expect((controllerAfterEnable.body as { reply?: string }).reply).toBe(
      "CONTROLLER OK"
    );
    const routeAfterEnable = await request(`${baseUrl}${ROUTE_PATH}`);
    expect(routeAfterEnable.status).toBe(200);
    expect(routeAfterEnable.text.trim()).toBe("PLAIN ROUTE OK");

    // Same listening server the whole time: no restart happened.
    expect(serverUrl(server)).toBe(baseUrl);
  });

  it("reports the plugin with a stable manifest id so the UI toggle can address it", async () => {
    const list = await request<
      Array<{ name: string; id?: string; enabled?: boolean }>
    >(`${baseUrl}/plugins`);
    expect(list.status).toBe(200);
    const entry = list.body.find((plugin) => plugin.name === FIXTURE_PLUGIN);
    expect(entry).toBeDefined();
    expect(entry?.id).toBe(FIXTURE_PLUGIN);
    expect(entry?.enabled).toBe(true);
  });
});
