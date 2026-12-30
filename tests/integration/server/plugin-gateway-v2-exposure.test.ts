/**
 * @module harness/tests/integration/server/plugin-gateway-v2-exposure.test
 * @summary WP3 verification (SAA-4802): a plugin model suppressed through the
 * harness `controllerExposure` option is still persisted for the adapter but
 * generates no gateway CRUD route, while a built-in model explicitly exposed
 * stays on the Nest generated-controller path and never appears in
 * `pluginHttp.describeRoutes()`.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelService } from "@decaf-ts/core";
import {
  routeGateEvaluatorFromClient,
  setRouteGateEvaluator,
} from "@decaf-ts/for-nest";
import { removeDir } from "../../unit/core/tools/support";
import {
  installWp3Surface,
  Wp3SuppressedModel,
} from "./fixtures/plugins/harness-wp3-gateway-fixture/surface";
import { bootHarness, postJson, request, serverUrl } from "./server-support";
import { PLUGIN_FIXTURES_ROOT } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const FIXTURE_PLUGIN = "harness-wp3-gateway-fixture";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp3-exposure-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp3-exposure-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

installWp3Surface();

setRouteGateEvaluator(
  routeGateEvaluatorFromClient({
    getBooleanValue: () => true,
  })
);

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: WP3 controllerExposure suppression and built-in Nest routes", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4837-wp3-exposure" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [FIXTURE_PLUGIN],
      controllerExposure: {
        Wp3SuppressedModel: false,
        Task: true,
      },
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    setRouteGateEvaluator(undefined);
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("suppresses the exposed model's CRUD routes while keeping the model persisted for ModelService", async () => {
    // Control: the sibling fixture model still exposes its route.
    const control = await postJson(`${baseUrl}/wp3-widgets`, {
      id: "exposure-control",
      label: "Control",
    });
    expect(control.status).toBe(201);

    expect((await request(`${baseUrl}/wp3-suppressed-models`)).status).toBe(404);
    expect(
      (
        await postJson(`${baseUrl}/wp3-suppressed-models`, {
          id: "suppressed-1",
          label: "Should not route",
        })
      ).status
    ).toBe(404);
    expect(
      (await request(`${baseUrl}/wp3-suppressed-models/suppressed-1`)).status
    ).toBe(404);

    expect(
      server.pluginHttp
        .describeRoutes()
        .filter(
          (route) =>
            route.owner === FIXTURE_PLUGIN &&
            route.path.startsWith("/wp3-suppressed-models")
        )
    ).toEqual([]);

    // The model is still registered with the active adapter and persists.
    const service = ModelService.forModel(Wp3SuppressedModel as any);
    const created = await service.create(
      new Wp3SuppressedModel({
        id: "suppressed-1",
        label: "Persisted without routes",
      })
    );
    expect(created.id).toBe("suppressed-1");
    const read = await service.read("suppressed-1");
    expect(read.label).toBe("Persisted without routes");
  });

  it("keeps an explicitly exposed built-in model's generated route on Nest with no gateway entry", async () => {
    const now = Date.now();
    const created = await postJson<{ id?: string }>(`${baseUrl}/harness-tasks`, {
      id: "task-exposed-1",
      title: "Exposed built-in task",
      status: "todo",
      priority: "medium",
      source: "local",
      order: 1,
      createdAt: now,
      updatedAt: now,
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe("task-exposed-1");
    const read = await request<Record<string, any>>(
      `${baseUrl}/harness-tasks/task-exposed-1`
    );
    expect(read.status).toBe(200);
    expect(read.body.title).toBe("Exposed built-in task");

    // Hand-written built-in routes remain on the Nest host surface too.
    expect((await request(`${baseUrl}/plugins`)).status).toBe(200);
    expect((await request(`${baseUrl}/workflows`)).status).toBe(200);

    const routes = server.pluginHttp.describeRoutes();
    expect(routes.filter((route) => route.owner === "@decaf-ts/harness")).toEqual(
      []
    );
    expect(
      routes.filter((route) => route.path.startsWith("/harness-tasks"))
    ).toEqual([]);
  });
});
