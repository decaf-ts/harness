/**
 * @module harness/tests/integration/server/plugin-gateway-v2-boot.test
 * @summary WP3 verification (SAA-4802) for a boot-enabled plugin: generated
 * model CRUD, custom repository @query/@route methods, aggregations:false
 * route suppression, and controller/plain routes are reachable at boot through
 * the unified gateway, 404 after runtime disable, and return after re-enable.
 * Built-in profile routes stay on Nest with no gateway entries owned by
 * `@decaf-ts/harness`.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  routeGateEvaluatorFromClient,
  setRouteGateEvaluator,
} from "@decaf-ts/for-nest";
import { removeDir } from "../../unit/core/tools/support";
import { installWp3Surface } from "./fixtures/plugins/harness-wp3-gateway-fixture/surface";
import {
  bootHarness,
  postJson,
  putJson,
  request,
  serverUrl,
} from "./server-support";
import { PLUGIN_FIXTURES_ROOT } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const FIXTURE_PLUGIN = "harness-wp3-gateway-fixture";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp3-boot-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp3-boot-home-"));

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

describe("harness server integration: WP3 plugin gateway v2 boot-enabled surface", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4837-wp3-boot" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [FIXTURE_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    setRouteGateEvaluator(undefined);
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  function toggle(action: "enable" | "disable") {
    return postJson(
      `${baseUrl}/plugins/${encodeURIComponent(FIXTURE_PLUGIN)}/${action}`,
      {}
    );
  }

  it("exposes CRUD, @query, and @route model paths through the gateway at boot with aggregations disabled and built-ins still on Nest", async () => {
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter((route) => route.owner === "@decaf-ts/harness")
    ).toEqual([]);

    // Existing built-in routes are still served by the Nest host surface.
    expect((await request(`${baseUrl}/plugins`)).status).toBe(200);
    expect((await request(`${baseUrl}/workflows`)).status).toBe(200);
    expect((await request(`${baseUrl}/settings`)).status).toBe(200);

    const first = await postJson(`${baseUrl}/wp3-widgets`, {
      id: "boot-1",
      label: "Alpha",
    });
    expect(first.status).toBe(201);
    expect((first.body as { label?: string }).label).toBe("Alpha");

    const second = await postJson(`${baseUrl}/wp3-widgets`, {
      id: "boot-2",
      label: "Unique",
    });
    expect(second.status).toBe(201);

    const read = await request<Record<string, any>>(
      `${baseUrl}/wp3-widgets/boot-1`
    );
    expect(read.status).toBe(200);
    expect(read.body.label).toBe("Alpha");

    const updated = await putJson<Record<string, any>>(
      `${baseUrl}/wp3-widgets/boot-1`,
      { id: "boot-1", label: "Alpha Updated", note: "updated" }
    );
    expect(updated.status).toBe(200);
    expect(updated.body.label).toBe("Alpha Updated");

    const queried = await request<Array<Record<string, any>>>(
      `${baseUrl}/wp3-widgets/query/findByLabel/Unique`
    );
    expect(queried.status).toBe(200);
    expect(Array.isArray(queried.body)).toBe(true);
    expect(queried.body.map((row) => row.id)).toContain("boot-2");

    const summary = await request<Record<string, any>>(
      `${baseUrl}/wp3-widgets/metadata/summary/boot-2`
    );
    expect(summary.status).toBe(200);
    expect(summary.body).toMatchObject({
      id: "boot-2",
      marker: "WP3_SUMMARY",
    });

    // aggregations:false maps to allowGroupingQueries:false, so no grouping
    // query route is generated or reachable.
    for (const path of [
      "/wp3-widgets/countOf/label",
      "/wp3-widgets/groupOf/label",
      "/wp3-widgets/distinctOf/label",
    ]) {
      expect((await request(`${baseUrl}${path}`)).status).toBe(404);
    }
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter(
          (route) =>
            route.owner === FIXTURE_PLUGIN &&
            /(countOf|groupOf|distinctOf)/.test(route.path)
        )
    ).toEqual([]);

    const deleted = await request(`${baseUrl}/wp3-widgets/boot-2`, {
      method: "DELETE",
    });
    expect([200, 204]).toContain(deleted.status);
    expect((await request(`${baseUrl}/wp3-widgets/boot-2`)).status).toBe(404);

    const ping = await request<{ reply?: string }>(
      `${baseUrl}/wp3-gateway/ping`
    );
    expect(ping.status).toBe(200);
    expect(ping.body.reply).toBe("WP3 PROBE OK");

    const plain = await request(`${baseUrl}/wp3-plugin/plain`);
    expect(plain.status).toBe(200);
    expect(plain.text.trim()).toBe("WP3 PLAIN OK");

    const di = await request<Record<string, any>>(`${baseUrl}/wp3-di/settings`);
    expect(di.status).toBe(200);
    expect(di.body.hasSettings).toBe(true);
    expect(di.body.id).toBe("global");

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

    // @featureFlag model request gates run on gateway-dispatched CRUD routes.
    gateFlags["wp3.gate.model403"] = false;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-models`, {
          id: "boot-gated-403",
          label: "Denied",
        })
      ).status
    ).toBe(403);
    gateFlags["wp3.gate.model403"] = true;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-models`, {
          id: "boot-gated-403",
          label: "Allowed",
        })
      ).status
    ).toBe(201);

    gateFlags["wp3.gate.model404"] = false;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-hidden-models`, {
          id: "boot-gated-404",
          label: "Hidden",
        })
      ).status
    ).toBe(404);
    gateFlags["wp3.gate.model404"] = true;
    expect(
      (
        await postJson(`${baseUrl}/wp3-gated-hidden-models`, {
          id: "boot-gated-404",
          label: "Visible",
        })
      ).status
    ).toBe(201);
  });

  it("404s boot-mounted model/controller/route surfaces after runtime disable and restores them on re-enable", async () => {
    const disabled = await toggle("disable");
    expect(disabled.status).toBe(201);
    expect((disabled.body as { enabled?: boolean }).enabled).toBe(false);

    expect((await request(`${baseUrl}/wp3-widgets`)).status).toBe(404);
    expect((await request(`${baseUrl}/wp3-widgets/boot-1`)).status).toBe(404);
    expect(
      (
        await request(`${baseUrl}/wp3-widgets/query/findByLabel/Unique`)
      ).status
    ).toBe(404);
    expect(
      (await request(`${baseUrl}/wp3-widgets/metadata/summary/boot-1`)).status
    ).toBe(404);
    expect((await request(`${baseUrl}/wp3-gateway/ping`)).status).toBe(404);
    expect((await request(`${baseUrl}/wp3-plugin/plain`)).status).toBe(404);
    expect(
      server.pluginHttp
        .describeRoutes()
        .filter((route) => route.owner === FIXTURE_PLUGIN)
    ).toEqual([]);

    const enabled = await toggle("enable");
    expect(enabled.status).toBe(201);
    expect((enabled.body as { enabled?: boolean }).enabled).toBe(true);

    const restored = await request<Record<string, any>>(
      `${baseUrl}/wp3-widgets/boot-1`
    );
    expect(restored.status).toBe(200);
    expect(restored.body.label).toBe("Alpha Updated");
    expect(
      (await request(`${baseUrl}/wp3-widgets/query/findByLabel/Unique`)).status
    ).toBe(200);
    expect(
      (await request(`${baseUrl}/wp3-widgets/metadata/summary/boot-1`)).status
    ).toBe(200);
    expect((await request(`${baseUrl}/wp3-gateway/ping`)).status).toBe(200);
    expect((await request(`${baseUrl}/wp3-plugin/plain`)).status).toBe(200);
  });
});
