/**
 * @module harness/tests/integration/server/plugin-runtime-controller-mount.test
 * @summary Regression coverage for SAA-3773 (parent SAA-3766 D1): a Nest
 * controller registered through `ctx.registerController` while the plugin is
 * disabled at boot must be mounted at runtime when the plugin is enabled, and
 * unmounted again on disable, without a process restart.
 *
 * This is the boot-disabled counterpart to `plugin-http-lifecycle.test.ts`,
 * which only exercises a controller that was already activated at boot (the
 * pre-boot `extraControllers` path). Here the fixture plugin is discovered but
 * NOT allowlisted, so `GET /http-lifecycle/controller` starts at 404 and can
 * only answer after `POST /plugins/:id/enable` mounts it against the live
 * loader state through `PluginHttpRegistry.mountController`.
 *
 * Booting from `lib/esm` mirrors production: the real pre-router
 * `PluginHttpRegistry` middleware, the real `PluginLoaderService`, and the live
 * `isEnabled` gate are used, not a stand-in.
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

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-runtime-controller-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-runtime-controller-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: runtime-mounted plugin controller (SAA-3773)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    // Boot with the fixture discovered but NOT allowlisted. Its controller has
    // therefore never been registered (pre-boot or runtime) at this point.
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3773-runtime-controller" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [],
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

  it("mounts a boot-disabled controller only after runtime enable, remounts on re-enable, and 404s on disable", async () => {
    // Boot state: the plugin is installed but inactive, so neither the
    // controller nor its plain route is reachable.
    const bootController = await request(`${baseUrl}${CONTROLLER_PATH}`);
    expect(bootController.status).toBe(404);
    const bootRoute = await request(`${baseUrl}${ROUTE_PATH}`);
    expect(bootRoute.status).toBe(404);

    // No restart has happened: the server we assert against never changed.
    const bootUrl = serverUrl(server);

    // Runtime enable mounts the controller through the live gate; the route
    // descriptor is added to the pre-router registry at the same time.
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

    // Disable must unmount the runtime controller on the very next request.
    const disabled = await toggle("disable");
    expect(disabled.status).toBe(201);
    expect((disabled.body as { enabled?: boolean }).enabled).toBe(false);

    const controllerAfterDisable = await request(`${baseUrl}${CONTROLLER_PATH}`);
    expect(controllerAfterDisable.status).toBe(404);
    const routeAfterDisable = await request(`${baseUrl}${ROUTE_PATH}`);
    expect(routeAfterDisable.status).toBe(404);

    // Re-enable remounts the same controller without a restart.
    const reEnabled = await toggle("enable");
    expect(reEnabled.status).toBe(201);
    expect((reEnabled.body as { enabled?: boolean }).enabled).toBe(true);

    const controllerAfterReEnable = await request(
      `${baseUrl}${CONTROLLER_PATH}`
    );
    expect(controllerAfterReEnable.status).toBe(200);
    expect((controllerAfterReEnable.body as { reply?: string }).reply).toBe(
      "CONTROLLER OK"
    );

    // Unrelated harness routes never depend on the plugin gate.
    const pluginsList = await request(`${baseUrl}/plugins`);
    expect(pluginsList.status).toBe(200);

    // Same listening server the whole time: mount/unmount happened live.
    expect(serverUrl(server)).toBe(bootUrl);
  });

  it("reports the runtime-enabled plugin as enabled so the UI toggle and detail can address it", async () => {
    const list = await request<
      Array<{ name: string; id?: string; enabled?: boolean }>
    >(`${baseUrl}/plugins`);
    expect(list.status).toBe(200);
    const entry = list.body.find((plugin) => plugin.name === FIXTURE_PLUGIN);
    expect(entry).toBeDefined();
    expect(entry?.enabled).toBe(true);
  });
});
