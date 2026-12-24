import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { HarnessError } from "../../../src/shared/errors";
import { INSPECTOR_PROVIDER_IDS } from "../../../src/backend/plugins/inspect/types";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarness, PLUGIN_FIXTURES_ROOT, toolsOf } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const PLUGIN_NAME = "harness-inspect-provider-fixture";
const PLUGIN_ID = "wp7-inspect-provider-fixture";
const FIXTURE_TOOL = "wp7_inspect_fixture_tool";
const ROUTE_PATH = "/wp7-inspect-provider/plain";
const REDACTED = "***redacted***";
const FIXTURE_SECRET = "sk-fixture-default-secret-abcdefgh";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp7-inspect-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp7-inspect-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

async function captureError(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error: unknown) {
    return error;
  }
  throw new Error("Expected action to throw");
}

describe("harness server integration: WP7 harness_inspect providers", () => {
  let server: HarnessServer;
  let inspectTool: any;
  let skillService: any;
  let promptService: any;
  let bus: any;

  function context() {
    return {
      sessionId: "wp7-int-inspect-session",
      workspaceRoot,
      workingDirectory: workspaceRoot,
    };
  }

  async function inspect(
    args: Record<string, any> = {}
  ): Promise<Record<string, any>> {
    const output = await inspectTool.execute(args, context());
    return output?.meta as Record<string, any>;
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4858-wp7-inspect" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [PLUGIN_NAME],
    });
    inspectTool = (toolsOf() as any).get("harness_inspect");
    skillService = Service.get("harness-skills") as any;
    promptService = Service.get("harness-prompts") as any;
    bus = Service.get("harness-event-bus") as any;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("wires live routes and compatibility into the snapshot and serves provider queries", async () => {
    expect(inspectTool).toBeDefined();

    const snapshot = await inspect();
    expect(Object.keys(snapshot)).toEqual(
      expect.arrayContaining([
        "services",
        "eventChannels",
        "sessionEventTypes",
        "tools",
        "skills",
        "promptSections",
        "plugins",
        "routes",
        "compatibility",
        "config",
      ])
    );
    expect(snapshot.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner: PLUGIN_NAME,
          method: "get",
          path: ROUTE_PATH,
          surface: "route",
          enabled: true,
        }),
      ])
    );
    expect(snapshot.compatibility.ok).toBe(true);
    expect(snapshot.compatibility.plugins).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: PLUGIN_NAME,
          id: PLUGIN_ID,
          ok: true,
        }),
      ])
    );

    const pluginDetail = await inspect({
      provider: "plugins",
      id: PLUGIN_NAME,
      detail: "full",
    });
    expect(pluginDetail.count).toBe(1);
    const plugin = pluginDetail.items[0];
    expect(plugin).toEqual(
      expect.objectContaining({
        name: PLUGIN_NAME,
        id: PLUGIN_ID,
        state: "active",
        capabilities: ["controllers", "tools"],
        config: {
          schema: expect.objectContaining({ type: "object" }),
          defaults: {
            endpoint: "https://fixture-plugin.example.test",
            apiKey: REDACTED,
          },
          volatile: ["apiKey"],
        },
        configVolatile: ["apiKey"],
      })
    );
    expect(plugin.manifest.config).toEqual(plugin.config);
    expect(plugin.effectsTree.total).toBeGreaterThan(0);
    expect(plugin.effectsTree.groups).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          group: "fixture",
          effects: expect.arrayContaining([
            expect.objectContaining({ label: "fixture-cleanup", count: 1 }),
          ]),
        }),
      ])
    );
    expect(plugin.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner: PLUGIN_NAME,
          method: "get",
          path: ROUTE_PATH,
          surface: "route",
          enabled: true,
        }),
      ])
    );
    expect(plugin.controllers.length).toBeGreaterThanOrEqual(1);
    expect(
      plugin.controllers.every(
        (route: any) =>
          route.owner === PLUGIN_NAME && route.surface === "controller"
      )
    ).toBe(true);
    expect(Array.isArray(plugin.models)).toBe(true);

    const routeById = await inspect({
      provider: "routes",
      id: `GET ${ROUTE_PATH}`,
    });
    expect(routeById.count).toBe(1);
    expect(routeById.items[0]).toEqual(
      expect.objectContaining({ owner: PLUGIN_NAME, path: ROUTE_PATH })
    );

    const toolById = await inspect({
      provider: "tools",
      id: FIXTURE_TOOL,
    });
    expect(toolById.count).toBe(1);
    expect(toolById.items[0]).toEqual(
      expect.objectContaining({
        name: FIXTURE_TOOL,
        description: "WP7 fixture plugin tool",
      })
    );

    const pluginConfig = await inspect({
      provider: "config",
      id: PLUGIN_ID,
    });
    expect(pluginConfig).toEqual(
      expect.objectContaining({
        provider: "config",
        id: PLUGIN_ID,
        found: true,
        available: true,
        volatile: ["apiKey"],
        defaults: {
          endpoint: "https://fixture-plugin.example.test",
          apiKey: REDACTED,
        },
      })
    );
    expect(pluginConfig).not.toHaveProperty("config");
    expect(JSON.stringify(pluginConfig)).not.toContain(FIXTURE_SECRET);

    const effectiveConfig = await inspect({ provider: "config" });
    expect(effectiveConfig.config.harness.llm.apiKey).toBe(REDACTED);

    const missingConfig = await inspect({
      provider: "config",
      id: "wp7-missing-plugin",
    });
    expect(missingConfig.found).toBe(false);
    expect(missingConfig.plugin).toBeNull();

    const all = await inspect({ provider: "all", detail: "full" });
    expect(Object.keys(all.results).sort()).toEqual(
      [...INSPECTOR_PROVIDER_IDS.filter((id) => id !== "all")].sort()
    );

    const invalid = await captureError(() =>
      inspectTool.execute({ provider: "invalid-provider" }, context())
    );
    expect(invalid).toBeInstanceOf(HarnessError);
    expect((invalid as any).code).toBe(400);
    expect(String((invalid as any).message)).toContain("InspectorQueryError");
    expect(JSON.stringify(all)).not.toContain(FIXTURE_SECRET);
  });

  it("keeps the live runtime state unchanged across provider queries", async () => {
    const capture = async () => ({
      skillsRevision: skillService.revisionNumber(),
      tools: toolsOf()
        .list()
        .map((definition) => definition.name),
      promptSections: promptService.listSections(),
      eventChannels: bus.listChannels(),
      pluginStatus: await server.loader.status(),
      routes: server.pluginHttp.describeRoutes(),
      contributionRevision: server.contributions.catalogRevision,
      commands: server.loader.commands.entries(),
    });

    const before = await capture();
    for (const provider of INSPECTOR_PROVIDER_IDS) {
      await inspect({ provider, detail: "full" });
      await inspect({ provider, detail: "summary" });
    }
    await inspect({ provider: "plugins", id: PLUGIN_NAME, detail: "full" });
    await inspect({ provider: "config", id: PLUGIN_ID });
    const after = await capture();

    expect(after).toEqual(before);
  });
});
