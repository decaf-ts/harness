/**
 * @module harness/tests/integration/server/plugin-gateway-v2-runtime.test
 * @summary WP3 verification (SAA-4802) for runtime plugin model/controller/route
 * mounting through the unified gateway: a boot-disabled fixture plugin must
 * answer 404 until `POST /plugins/:id/enable`, mount CRUD/query/route surfaces
 * plus constructor DI and route gates, 404 on the very next request after
 * disable, and restore on re-enable without a restart.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelService } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import {
  routeGateEvaluatorFromClient,
  setRouteGateEvaluator,
} from "@decaf-ts/for-nest";
import { removeDir } from "../../unit/core/tools/support";
import {
  installWp3Surface,
  Wp3Widget,
  Wp3ProbeController,
} from "./fixtures/plugins/harness-wp3-gateway-fixture/surface";
import { bootHarness, postJson, request, serverUrl } from "./server-support";
import { PLUGIN_FIXTURES_ROOT } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const FIXTURE_PLUGIN = "harness-wp3-gateway-fixture";
const COLLISION_PLUGIN = "harness-wp3-collision-fixture";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp3-runtime-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp3-runtime-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

installWp3Surface();

const gateFlags: Record<string, boolean> = {
  "wp3.gate.controller404": true,
  "wp3.gate.controller403": true,
  "wp3.gate.model403": true,
  "wp3.gate.model404": true,
  "wp3.gate.summary": true,
};
setRouteGateEvaluator(
  routeGateEvaluatorFromClient({
    getBooleanValue: (key: string) => gateFlags[key] === true,
  })
);

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: WP3 plugin gateway v2 runtime lifecycle", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4837-wp3-runtime" },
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
    setRouteGateEvaluator(undefined);
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  function toggle(plugin: string, action: "enable" | "disable") {
    return postJson(
      `${baseUrl}/plugins/${encodeURIComponent(plugin)}/${action}`,
      {}
    );
  }

  async function ensureEnabled(): Promise<void> {
    const status = await toggle(FIXTURE_PLUGIN, "enable");
    expect(status.status).toBe(201);
    expect((status.body as { enabled?: boolean }).enabled).toBe(true);
  }

  it("keeps model/controller/route surfaces at 404 while boot-disabled, mounts them on runtime enable, 404s on disable, and restores on re-enable", async () => {
    // Boot state: the fixture is discovered but not allowlisted, so no route
    // from its models, controllers, or plain route registrations exists.
    expect((await request(`${baseUrl}/wp3-widgets`)).status).toBe(404);
    expect(
      (
        await postJson(`${baseUrl}/wp3-widgets`, {
          id: "boot-disabled",
          label: "Nope",
        })
      ).status
    ).toBe(404);
    expect((await request(`${baseUrl}/wp3-gateway/ping`)).status).toBe(404);
    expect((await request(`${baseUrl}/wp3-plugin/plain`)).status).toBe(404);
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter((route) => route.owner === FIXTURE_PLUGIN)
    ).toEqual([]);

    await ensureEnabled();

    // Generated model CRUD is reachable through the gateway immediately.
    const created = await postJson(`${baseUrl}/wp3-widgets`, {
      id: "runtime-1",
      label: "Runtime",
      note: "created after enable",
    });
    expect(created.status).toBe(201);
    expect((created.body as { label?: string }).label).toBe("Runtime");

    const read = await request<Record<string, any>>(
      `${baseUrl}/wp3-widgets/runtime-1`
    );
    expect(read.status).toBe(200);
    expect(read.body.note).toBe("created after enable");

    // Custom repository @query and @route surface twice via the gateway.
    const queried = await request<Array<Record<string, any>>>(
      `${baseUrl}/wp3-widgets/query/findByLabel/Runtime`
    );
    expect(queried.status).toBe(200);
    expect(Array.isArray(queried.body)).toBe(true);
    expect(queried.body.some((row) => row.id === "runtime-1")).toBe(true);

    const summary = await request<Record<string, any>>(
      `${baseUrl}/wp3-widgets/metadata/summary/runtime-1`
    );
    expect(summary.status).toBe(200);
    expect(summary.body).toMatchObject({
      id: "runtime-1",
      marker: "WP3_SUMMARY",
      source: "wp3-route",
    });

    // Horizon: controller and plain route both mounted at runtime.
    const ping = await request<{ reply?: string }>(
      `${baseUrl}/wp3-gateway/ping`
    );
    expect(ping.status).toBe(200);
    expect(ping.body.reply).toBe("WP3 PROBE OK");

    const plain = await request(`${baseUrl}/wp3-plugin/plain`);
    expect(plain.status).toBe(200);
    expect(plain.text.trim()).toBe("WP3 PLAIN OK");

    // Controller constructor DI resolves the harness SettingsService through
    // the gateway's ModuleRef + decaf Service.get resolver.
    const di = await request<Record<string, any>>(`${baseUrl}/wp3-di/settings`);
    expect(di.status).toBe(200);
    expect(di.body.hasSettings).toBe(true);
    expect(di.body.id).toBe("global");
    expect(typeof di.body.guard).toBe("string");

    // describeRoutes exposes owner/method/path/enabled/surface for every live
    // runtime-owned surface and never reports built-in ownership.
    const routes = server.pluginHttp.describeRoutes();
    expect(routes).toEqual(
      expect.arrayContaining([
        {
          owner: FIXTURE_PLUGIN,
          surface: "model",
          method: "post",
          path: "/wp3-widgets",
          enabled: true,
        },
        {
          owner: FIXTURE_PLUGIN,
          surface: "model",
          method: "get",
          path: "/wp3-widgets/query/findByLabel/:label",
          enabled: true,
        },
        {
          owner: FIXTURE_PLUGIN,
          surface: "controller",
          method: "get",
          path: "/wp3-gateway/ping",
          enabled: true,
        },
        {
          owner: FIXTURE_PLUGIN,
          surface: "route",
          method: "get",
          path: "/wp3-plugin/plain",
          enabled: true,
        },
      ])
    );
    expect(routes.filter((route) => route.owner === "@decaf-ts/harness")).toEqual(
      []
    );

    // Disable unmounts the model, controller, and plain route on the very next
    // request, without a restart.
    const disabled = await toggle(FIXTURE_PLUGIN, "disable");
    expect(disabled.status).toBe(201);
    expect((disabled.body as { enabled?: boolean }).enabled).toBe(false);

    expect((await request(`${baseUrl}/wp3-widgets/runtime-1`)).status).toBe(404);
    expect(
      (
        await postJson(`${baseUrl}/wp3-widgets`, {
          id: "after-disable",
          label: "Nope",
        })
      ).status
    ).toBe(404);
    expect((await request(`${baseUrl}/wp3-gateway/ping`)).status).toBe(404);
    expect((await request(`${baseUrl}/wp3-plugin/plain`)).status).toBe(404);
    expect((await request(`${baseUrl}/wp3-di/settings`)).status).toBe(404);
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter((route) => route.owner === FIXTURE_PLUGIN)
    ).toEqual([]);

    // Re-enable restores the same routes and the persisted row without restart.
    await ensureEnabled();
    const restored = await request<Record<string, any>>(
      `${baseUrl}/wp3-widgets/runtime-1`
    );
    expect(restored.status).toBe(200);
    expect(restored.body.label).toBe("Runtime");
    expect((await request(`${baseUrl}/wp3-gateway/ping`)).status).toBe(200);
    expect((await request(`${baseUrl}/wp3-plugin/plain`)).status).toBe(200);
    const requery = await request<Array<Record<string, any>>>(
      `${baseUrl}/wp3-widgets/query/findByLabel/Runtime`
    );
    expect(requery.status).toBe(200);
    expect(requery.body.some((row) => row.id === "runtime-1")).toBe(true);
    expect(
      (await request(`${baseUrl}/wp3-widgets/metadata/summary/runtime-1`))
        .status
    ).toBe(200);
  });

  it("enforces @featureFlag request gates on runtime controller, model, and repository routes through setRouteGateEvaluator", async () => {
    await ensureEnabled();

    const open = await request<{ open?: boolean }>(
      `${baseUrl}/wp3-gates/open`
    );
    expect(open.status).toBe(200);
    expect(open.body.open).toBe(true);

    // Controller gates: default hideAs 404 and explicit hideAs 403.
    gateFlags["wp3.gate.controller404"] = false;
    const controllerHidden = await request(`${baseUrl}/wp3-gates/hidden`);
    expect(controllerHidden.status).toBe(404);
    gateFlags["wp3.gate.controller404"] = true;
    expect((await request(`${baseUrl}/wp3-gates/hidden`)).status).toBe(200);

    gateFlags["wp3.gate.controller403"] = false;
    const controllerForbidden = await request(`${baseUrl}/wp3-gates/forbidden`);
    expect(controllerForbidden.status).toBe(403);
    gateFlags["wp3.gate.controller403"] = true;
    expect((await request(`${baseUrl}/wp3-gates/forbidden`)).status).toBe(200);

    // Model gates: 403 and 404 hideAs statuses on generated CRUD routes.
    gateFlags["wp3.gate.model403"] = false;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-models`, {
          id: "gated-403",
          label: "Denied",
        })
      ).status
    ).toBe(403);
    gateFlags["wp3.gate.model403"] = true;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-models`, {
          id: "gated-403",
          label: "Allowed",
        })
      ).status
    ).toBe(201);
    expect(
      (await request(`${baseUrl}/wp3-gated-models/gated-403`)).status
    ).toBe(200);

    gateFlags["wp3.gate.model404"] = false;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-hidden-models`, {
          id: "gated-404",
          label: "Hidden",
        })
      ).status
    ).toBe(404);
    gateFlags["wp3.gate.model404"] = true;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-hidden-models`, {
          id: "gated-404",
          label: "Visible",
        })
      ).status
    ).toBe(201);

    // Repository member gate on the custom @route surfaces through the gateway.
    gateFlags["wp3.gate.summary"] = false;
    expect(
      (await request(`${baseUrl}/wp3-widgets/metadata/summary/runtime-1`))
        .status
    ).toBe(404);
    gateFlags["wp3.gate.summary"] = true;
    expect(
      (await request(`${baseUrl}/wp3-widgets/metadata/summary/runtime-1`))
        .status
    ).toBe(200);
  });

  it("keeps the plugin model's ModelService resolvable and visible to the decaf service registry used at shutdown", async () => {
    await ensureEnabled();
    const service = ModelService.forModel(Wp3Widget as any);
    expect(service).toBeInstanceOf(ModelService);
    expect(ModelService.getService(Wp3Widget as any)).toBe(service);

    const services = Injectables.services() as Record<string, unknown>;
    const key = `${(Wp3Widget as any).name}Service`;
    expect(Object.prototype.hasOwnProperty.call(services, key)).toBe(true);
    expect(services[key]).toBeDefined();
  });

  it("rejects a cross-owner route collision with an explicit error naming both owners while preserving the first owner's route", async () => {
    await ensureEnabled();

    const collision = await toggle(COLLISION_PLUGIN, "enable");
    expect(collision.status).toBeGreaterThanOrEqual(400);

    const statuses = await request<
      Array<{ name: string; enabled?: boolean; error?: string }>
    >(`${baseUrl}/plugins`);
    expect(statuses.status).toBe(200);
    const collisionStatus = statuses.body.find(
      (plugin) => plugin.name === COLLISION_PLUGIN
    );
    expect(collisionStatus?.enabled).toBe(false);
    const collisionError = String(collisionStatus?.error ?? "");
    expect(collisionError).toContain("Plugin route conflict");
    expect(collisionError).toContain(FIXTURE_PLUGIN);
    expect(collisionError).toContain(COLLISION_PLUGIN);
    expect(collisionError).toContain("/wp3-plugin/plain");

    // The original owner's route and descriptor survive the rejected mount.
    const plain = await request(`${baseUrl}/wp3-plugin/plain`);
    expect(plain.status).toBe(200);
    expect(plain.text.trim()).toBe("WP3 PLAIN OK");
    const routes = server.pluginHttp.describeRoutes();
    expect(
      routes.filter((route) => route.owner === COLLISION_PLUGIN)
    ).toEqual([]);
    expect(
      routes.filter(
        (route) =>
          route.owner === FIXTURE_PLUGIN &&
          route.path === "/wp3-plugin/plain"
      )
    ).toEqual([
      {
        owner: FIXTURE_PLUGIN,
        surface: "route",
        method: "get",
        path: "/wp3-plugin/plain",
        enabled: true,
      },
    ]);
  });

  it("gates a directly mounted managed controller by live owner state and reports enabled=false in describeRoutes", async () => {
    const disable = await toggle(FIXTURE_PLUGIN, "disable");
    expect(disable.status).toBe(201);

    const dispose = server.pluginHttp.mountController(
      FIXTURE_PLUGIN,
      Wp3ProbeController,
      { surface: "controller" }
    );
    const described = server.pluginHttp
      .describeRoutes()
      .filter(
        (route) =>
          route.owner === FIXTURE_PLUGIN &&
          route.path === "/wp3-gateway/ping"
      );
    expect(described).toEqual([
      {
        owner: FIXTURE_PLUGIN,
        surface: "controller",
        method: "get",
        path: "/wp3-gateway/ping",
        enabled: false,
      },
    ]);
    expect((await request(`${baseUrl}/wp3-gateway/ping`)).status).toBe(404);
    dispose();
  });
});
