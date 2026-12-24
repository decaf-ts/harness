import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HarnessError } from "../../../src/shared/errors";
import {
  SkillRegistryService,
  type SkillProvider,
} from "../../../src/backend/core/skills/SkillRegistryService";
import { INSPECTOR_PROVIDER_IDS } from "../../../src/backend/plugins/inspect/types";
import { PluginHttpRegistry } from "../../../src/backend/plugins/PluginHttpRegistry";
import {
  HarnessInspectTool,
  HARNESS_INSPECT_PARAMETERS,
} from "../../../src/backend/plugins/tools/harness-inspect.tool";
import { ProbeTool, removeDir, tempDir } from "../core/tools/support";
import {
  cleanupWp2Harness,
  createWp2Harness,
  makeContextFactory,
  type Wp2Harness,
} from "./wp2-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ACTIVE_PLUGIN = "wp7-inspect-active";
const INACTIVE_PLUGIN = "wp7-inspect-inactive";
const FAILING_PLUGIN = "wp7-inspect-failing";
const FIXTURE_TOOL = "inspect_fixture_tool";
const SECOND_TOOL = "inspect_second_tool";
const SECRET_TOOL = "inspect_secret_tool";
const FIXTURE_SKILL = "inspect-fixture-skill";
const OTHER_SKILL = "inspect-other-skill";
const SECRET_PATH = "/wp7-inspect/route";

const REDACTED = "***redacted***";

const ENV_API_KEY = "sk-env-secret-abcdefghijklmnop";
const ENV_DB_PASSWORD = "env-db-password";
const ENV_URL = `postgres://envuser:${ENV_DB_PASSWORD}@db.example.test/app`;
const PLUGIN_DEFAULT_SECRET = "plugin-default-secret-value";
const PLUGIN_HOOK_PASSWORD = "hook-url-pass";
const PLUGIN_HOOK_TOKEN = "hookQueryToken";
const TOOL_BEARER_SECRET = "tool.secret.token";
const TOOL_URL_PASSWORD = "tool-url-pass";
const TOOL_QUERY_TOKEN = "tool-query-token";
const TOOL_SK_SECRET = "sk-tooltoken1234567890";
const TOOL_AWS_SECRET = "AKIAABCDEFGHIJKLMNOP";
const TOOL_JWT_SECRET =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ3cDcifQ.c2lnbmF0dXJlLXZhbHVl";
const EFFECT_SECRET = "effect.secret.token";
const FAILURE_BEARER_SECRET = "fail.secret.token";
const FAILURE_URL_PASSWORD = "fail-url-pass";
const FAILURE_SK_SECRET = "sk-failtoken1234567890";
const SKILL_URL_PASSWORD = "skill-url-pass";
const SKILL_SK_SECRET = "sk-skilltoken1234567890";
const SURFACE_SECRET = "surface.secret.token";

const SECRET_TOOL_DESCRIPTION = [
  "Fixture tool with embedded credentials",
  `Authorization: Bearer ${TOOL_BEARER_SECRET}`,
  `https://tooluser:${TOOL_URL_PASSWORD}@tool.example.test/path?token=${TOOL_QUERY_TOKEN}`,
  TOOL_SK_SECRET,
  TOOL_AWS_SECRET,
  TOOL_JWT_SECRET,
].join(" ");

const FAILURE_MESSAGE =
  `fixture activation failure Authorization: Bearer ${FAILURE_BEARER_SECRET} ` +
  `https://failuser:${FAILURE_URL_PASSWORD}@fail.example.test/path ${FAILURE_SK_SECRET}`;

const ACTIVE_PLUGIN_SCHEMA = {
  type: "object",
  properties: {
    endpoint: { type: "string" },
    apiKey: { type: "string" },
    webhook: { type: "string" },
  },
  required: ["endpoint"],
};

const ACTIVE_PLUGIN_DEFAULTS = {
  endpoint: "https://plugin.example.test/api",
  apiKey: PLUGIN_DEFAULT_SECRET,
  webhook: `https://hookuser:${PLUGIN_HOOK_PASSWORD}@hooks.example.test/notify?token=${PLUGIN_HOOK_TOKEN}`,
};

const ACTIVE_PLUGIN_VOLATILE = ["apiKey", "webhook"];

const ACTIVE_BUNDLE = `export const bundles = [{
  name: "wp7-active-bundle",
  register(ctx) {
    ctx.effect(() => undefined, { label: "alpha-one", group: "alpha" });
    ctx.effect(() => undefined, { label: "alpha-two", group: "alpha" });
    ctx.effect(() => undefined, { label: "beta-one", group: "beta" });
    ctx.effect(() => undefined, {
      label: "Authorization: Bearer ${EFFECT_SECRET}",
      group: "secrets",
    });
  },
}];\n`;

const INACTIVE_BUNDLE = `export const bundles = [{ name: "wp7-inactive-bundle", register() {} }];\n`;

const FAILING_BUNDLE = `export const bundles = [{
  name: "wp7-failing-bundle",
  register() {
    throw new Error(${JSON.stringify(FAILURE_MESSAGE)});
  },
}];\n`;

const RAW_SECRETS = [
  ENV_API_KEY,
  ENV_DB_PASSWORD,
  PLUGIN_DEFAULT_SECRET,
  PLUGIN_HOOK_PASSWORD,
  PLUGIN_HOOK_TOKEN,
  TOOL_BEARER_SECRET,
  TOOL_URL_PASSWORD,
  TOOL_QUERY_TOKEN,
  TOOL_SK_SECRET,
  TOOL_AWS_SECRET,
  TOOL_JWT_SECRET,
  EFFECT_SECRET,
  FAILURE_BEARER_SECRET,
  FAILURE_URL_PASSWORD,
  FAILURE_SK_SECRET,
  SKILL_URL_PASSWORD,
  SKILL_SK_SECRET,
  SURFACE_SECRET,
];

class DescribedProbeTool extends ProbeTool {
  override readonly description: string;

  constructor(name: string, description: string) {
    super(name, () => "probe-output");
    this.description = description;
  }
}

@Controller("wp7-inspect")
class Wp7InspectController {
  @Get("controller")
  ping() {
    return { ok: true };
  }
}

@Controller("wp7-inspect-model")
class Wp7InspectModelController {
  @Get("list")
  list() {
    return [];
  }
}

interface PluginSpec {
  version?: string;
  plugin: Record<string, any>;
  bundleSource: string;
}

async function writeInspectPlugin(
  root: string,
  name: string,
  spec: PluginSpec
): Promise<string> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: spec.version ?? "1.0.0",
        private: true,
        type: "module",
        decaf: { plugin: spec.plugin },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(join(directory, "bundle.mjs"), spec.bundleSource, "utf8");
  return directory;
}

async function captureError(action: () => Promise<unknown>): Promise<unknown> {
  try {
    await action();
  } catch (error: unknown) {
    return error;
  }
  throw new Error("Expected action to throw");
}

describe("harness_inspect inspectors (SAA-4809 WP7)", () => {
  let base: string;
  let harness: Wp2Harness;
  let skills: SkillRegistryService;
  let pluginHttp: PluginHttpRegistry;
  let tool: HarnessInspectTool;
  const disposers: Array<() => void> = [];

  function context() {
    return {
      sessionId: "wp7-inspect-session",
      workspaceRoot: base,
      workingDirectory: base,
    };
  }

  async function inspect(
    args: Record<string, any> = {}
  ): Promise<Record<string, any>> {
    const output = await tool.execute(args, context());
    return output.meta as Record<string, any>;
  }

  beforeEach(async () => {
    base = await tempDir("harness-wp7-inspect-");
    const pluginsRoot = join(base, "plugins");
    const installRoot = join(base, "install");
    await mkdir(pluginsRoot, { recursive: true });
    await mkdir(installRoot, { recursive: true });

    harness = createWp2Harness();
    harness.tools.configure({
      guardMode: "auto",
      workspaceRoot: base,
      maxConcurrent: 1,
    });
    skills = new SkillRegistryService();
    pluginHttp = new PluginHttpRegistry((name) =>
      harness.loader.isEnabled(name)
    );

    await writeInspectPlugin(pluginsRoot, ACTIVE_PLUGIN, {
      version: "1.2.0",
      plugin: {
        apiVersion: 2,
        id: ACTIVE_PLUGIN,
        capabilities: ["tools"],
        bundles: ["./bundle.mjs"],
        config: {
          schema: ACTIVE_PLUGIN_SCHEMA,
          defaults: ACTIVE_PLUGIN_DEFAULTS,
          volatile: ACTIVE_PLUGIN_VOLATILE,
        },
      },
      bundleSource: ACTIVE_BUNDLE,
    });
    await writeInspectPlugin(pluginsRoot, INACTIVE_PLUGIN, {
      version: "0.1.0",
      plugin: {
        apiVersion: 2,
        id: "wp7-inspect-inactive-id",
        capabilities: ["tools"],
        dependsOn: { [ACTIVE_PLUGIN]: "^1.0.0" },
        inject: ["harness-tools"],
        bundles: ["./bundle.mjs"],
      },
      bundleSource: INACTIVE_BUNDLE,
    });
    await writeInspectPlugin(pluginsRoot, FAILING_PLUGIN, {
      version: "1.0.0",
      plugin: {
        apiVersion: 2,
        id: FAILING_PLUGIN,
        capabilities: ["tools"],
        bundles: ["./bundle.mjs"],
      },
      bundleSource: FAILING_BUNDLE,
    });

    harness.loader.initialize(
      {
        roots: [pluginsRoot],
        installRoot,
        enabled: [ACTIVE_PLUGIN, FAILING_PLUGIN],
        contributions: harness.contributions,
      },
      makeContextFactory(harness),
      harness.registry
    );
    const statuses = await harness.loader.activateAll();
    expect(
      statuses.find((status) => status.name === ACTIVE_PLUGIN)?.state
    ).toBe("active");
    expect(
      statuses.find((status) => status.name === FAILING_PLUGIN)?.state
    ).toBe("failed");

    const skillProvider: SkillProvider = {
      name: "wp7-inspect-skills",
      discover: async () => [
        {
          name: FIXTURE_SKILL,
          description: `Fixture skill carrying ${SKILL_SK_SECRET}`,
          source: "project",
          path: `https://skilluser:${SKILL_URL_PASSWORD}@skills.example.test/${FIXTURE_SKILL}`,
        },
        {
          name: OTHER_SKILL,
          description: "Other fixture skill",
          source: "project",
          path: `/skills/${OTHER_SKILL}/SKILL.md`,
        },
      ],
      load: async (name: string) => ({
        name,
        description: `Fixture skill carrying ${SKILL_SK_SECRET}`,
        source: "project",
        content: "Fixture skill body.",
      }),
    };
    const disposeSkillProvider = skills.registerProvider(skillProvider);
    disposers.push(disposeSkillProvider);

    disposers.push(
      harness.tools.register(
        new DescribedProbeTool(FIXTURE_TOOL, "Fixture probe tool")
      )
    );
    disposers.push(
      harness.tools.register(
        new DescribedProbeTool(SECOND_TOOL, "Second fixture probe tool")
      )
    );
    disposers.push(
      harness.tools.register(
        new DescribedProbeTool(SECRET_TOOL, SECRET_TOOL_DESCRIPTION)
      )
    );

    disposers.push(
      harness.bus.register("inspect/alpha", "serial", () => undefined)
    );
    disposers.push(
      harness.bus.register("inspect/beta", "emit", () => undefined)
    );
    disposers.push(
      harness.bus.register("inspect/beta", "emit", () => undefined)
    );
    disposers.push(
      harness.prompts.section({
        name: "inspect/alpha",
        order: 10,
        text: "Alpha fixture section",
      })
    );
    disposers.push(
      harness.prompts.section({
        name: "inspect/beta",
        order: 20,
        text: "Beta fixture section",
      })
    );

    disposers.push(
      harness.registry.provide(
        "harness-tools",
        harness.tools,
        "plugin-alpha",
        "1.2.3"
      )
    );
    disposers.push(
      harness.registry.provide(
        "inspect-custom-service",
        { ready: true },
        "plugin-beta",
        "2.0.0"
      )
    );

    disposers.push(
      pluginHttp.registerRoute(ACTIVE_PLUGIN, {
        method: "get",
        path: SECRET_PATH,
        handler(_request, response) {
          response.statusCode = 200;
          response.end("ok");
        },
      })
    );
    disposers.push(
      pluginHttp.mountController(ACTIVE_PLUGIN, Wp7InspectController, {
        surface: "controller",
      })
    );
    disposers.push(
      pluginHttp.mountController(ACTIVE_PLUGIN, Wp7InspectModelController, {
        surface: "model",
      })
    );
    disposers.push(
      pluginHttp.registerRoute("other-owner", {
        method: "get",
        path: "/wp7-other/route",
        handler(_request, response) {
          response.statusCode = 200;
          response.end("ok");
        },
      })
    );

    disposers.push(
      harness.contributions.registerSurface({
        surface: "tool",
        id: "wp7-surface-tool",
        pluginId: ACTIVE_PLUGIN,
        label: "WP7 Surface Tool",
        description: "Fixture surface owned by the active plugin",
        type: "tool",
      })
    );
    disposers.push(
      harness.contributions.registerSurface({
        surface: "widget",
        id: "wp7-surface-secret",
        pluginId: ACTIVE_PLUGIN,
        label: `Secret widget Bearer ${SURFACE_SECRET}`,
        description: "https://surface-user:surface-pass@surfaces.example.test/x",
        type: "widget",
      })
    );
    disposers.push(
      harness.contributions.register(
        {
          kind: "command",
          id: "wp7.run",
          label: "/wp7.run",
          title: "WP7 Run",
          description: "Run the WP7 fixture command",
          pluginId: ACTIVE_PLUGIN,
          data: {
            label: "/wp7.run",
            category: "fixtures",
            shortcut: "Ctrl+R",
            signature: "wp7.run()",
            parameters: { type: "object", properties: {} },
          },
        } as any,
        { pluginId: ACTIVE_PLUGIN }
      )
    );
    disposers.push(
      harness.loader.commands.register(
        { id: "wp7.run", run: () => "wp7-run" },
        { pluginId: ACTIVE_PLUGIN }
      )
    );
    disposers.push(
      harness.loader.commands.register(
        { id: "wp7.handler", run: () => "wp7-handler" },
        { pluginId: ACTIVE_PLUGIN }
      )
    );

    tool = new HarnessInspectTool({
      registry: harness.registry,
      bus: harness.bus,
      tools: harness.tools,
      skills,
      prompts: harness.prompts,
      plugins: harness.loader,
      pluginHttp,
      contributions: harness.contributions,
      commands: harness.loader.commands,
      environment: {
        harness: {
          llm: {
            provider: "mock",
            model: "fixture-model",
            apiKey: ENV_API_KEY,
          },
        },
        persistence: { adapter: "ram" },
        database: {
          dsn: ENV_URL,
          token: ENV_DB_PASSWORD,
        },
      },
    });
  });

  afterEach(async () => {
    for (const dispose of disposers.splice(0).reverse()) {
      try {
        dispose();
      } catch {
        // Best-effort cleanup must not mask a test failure.
      }
    }
    await cleanupWp2Harness(harness);
    await removeDir(base);
  });

  it("keeps the no-arg snapshot backward compatible while adding routes and compatibility", async () => {
    const snapshot = await inspect();

    expect(Object.keys(snapshot)).toEqual(
      expect.arrayContaining([
        "services",
        "eventChannels",
        "sessionEventTypes",
        "approvalChannel",
        "guardMode",
        "tools",
        "skills",
        "promptSections",
        "plugins",
        "pluginWatcher",
        "routes",
        "compatibility",
        "config",
      ])
    );
    expect(snapshot.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner: ACTIVE_PLUGIN,
          method: "get",
          path: SECRET_PATH,
          surface: "route",
          enabled: true,
        }),
      ])
    );
    expect(snapshot.compatibility.ok).toBe(true);
    expect(snapshot.compatibility.plugins).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: ACTIVE_PLUGIN,
          id: ACTIVE_PLUGIN,
          ok: true,
        }),
        expect.objectContaining({
          name: INACTIVE_PLUGIN,
          id: "wp7-inspect-inactive-id",
          ok: true,
        }),
      ])
    );
    expect(snapshot.config.harness.llm.apiKey).toBe(REDACTED);
    expect(snapshot.config.database.token).toBe(REDACTED);
    expect(JSON.stringify(snapshot.config)).not.toContain(ENV_API_KEY);
  });

  it("filters each provider by id and applies summary versus full detail", async () => {
    const serviceSummary = await inspect({
      provider: "services",
      id: "inspect-custom-service",
    });
    expect(serviceSummary).toEqual(
      expect.objectContaining({
        provider: "services",
        id: "inspect-custom-service",
        detail: "summary",
        count: 1,
        truncated: false,
      })
    );
    expect(serviceSummary.items).toEqual([
      {
        key: "inspect-custom-service",
        serviceKey: "inspect-custom-service",
        available: true,
        source: "provider",
        owners: ["plugin-beta"],
        overrides: [
          {
            owner: "plugin-beta",
            source: "provider",
            active: true,
          },
        ],
        providerCount: 1,
      },
    ]);
    expect(serviceSummary.items[0]).not.toHaveProperty("providers");

    const serviceFull = await inspect({
      provider: "services",
      id: "inspect-custom-service",
      detail: "full",
    });
    expect(serviceFull.detail).toBe("full");
    expect(serviceFull.items[0]).toEqual(
      expect.objectContaining({
        key: "inspect-custom-service",
        providers: [
          {
            owner: "plugin-beta",
            version: "2.0.0",
            active: true,
            key: "inspect-custom-service",
          },
        ],
      })
    );
    expect(serviceFull.items[0]).not.toHaveProperty("providerCount");

    const serviceByKey = await inspect({
      provider: "services",
      id: "harness-tools",
    });
    expect(serviceByKey.count).toBe(1);
    expect(serviceByKey.items[0].serviceKey).toBe("harness-tools");
    expect(serviceByKey.items[0].owners).toContain("plugin-alpha");

    const missingService = await inspect({
      provider: "services",
      id: "not-a-service",
    });
    expect(missingService.count).toBe(0);
    expect(missingService.items).toEqual([]);

    const eventFiltered = await inspect({
      provider: "events",
      id: "inspect/alpha",
    });
    expect(eventFiltered).toEqual(
      expect.objectContaining({
        provider: "events",
        id: "inspect/alpha",
        detail: "summary",
        count: 1,
        truncated: false,
      })
    );
    expect(eventFiltered.items).toEqual([
      { event: "inspect/alpha", mode: "serial", handlers: 1 },
    ]);
    const eventAll = await inspect({ provider: "events", detail: "full" });
    expect(eventAll.detail).toBe("full");
    expect(eventAll.count).toBe(eventAll.items.length);
    expect(eventAll.count).toBeGreaterThanOrEqual(2);
    expect(eventAll.items).toEqual(
      expect.arrayContaining([
        { event: "inspect/alpha", mode: "serial", handlers: 1 },
        { event: "inspect/beta", mode: "emit", handlers: 2 },
      ])
    );
    const missingEvent = await inspect({
      provider: "events",
      id: "inspect/missing",
    });
    expect(missingEvent.count).toBe(0);
    expect(missingEvent.items).toEqual([]);

    const toolSummary = await inspect({
      provider: "tools",
      id: FIXTURE_TOOL,
    });
    expect(toolSummary.detail).toBe("summary");
    expect(toolSummary.count).toBe(1);
    expect(toolSummary.items).toEqual([
      {
        name: FIXTURE_TOOL,
        description: "Fixture probe tool",
        requiresApproval: false,
        hasParameters: true,
      },
    ]);
    const toolFull = await inspect({
      provider: "tools",
      id: FIXTURE_TOOL,
      detail: "full",
    });
    expect(toolFull.detail).toBe("full");
    expect(toolFull.items[0]).toEqual(
      expect.objectContaining({
        name: FIXTURE_TOOL,
        description: "Fixture probe tool",
        requiresApproval: false,
        parameters: expect.any(Object),
      })
    );
    expect(toolFull.items[0]).not.toHaveProperty("hasParameters");
    const missingTool = await inspect({
      provider: "tools",
      id: "not-a-tool",
    });
    expect(missingTool.count).toBe(0);
    expect(missingTool.items).toEqual([]);

    const skillSummary = await inspect({
      provider: "skills",
      id: FIXTURE_SKILL,
    });
    expect(skillSummary.count).toBe(1);
    expect(skillSummary.items).toEqual([
      {
        name: FIXTURE_SKILL,
        description: expect.any(String),
        source: "project",
      },
    ]);
    expect(skillSummary.items[0]).not.toHaveProperty("path");
    const skillFull = await inspect({
      provider: "skills",
      id: FIXTURE_SKILL,
      detail: "full",
    });
    expect(skillFull.items[0]).toEqual(
      expect.objectContaining({
        name: FIXTURE_SKILL,
        path: expect.stringContaining(FIXTURE_SKILL),
      })
    );
    const missingSkill = await inspect({
      provider: "skills",
      id: "not-a-skill",
    });
    expect(missingSkill.count).toBe(0);
    expect(missingSkill.items).toEqual([]);

    const promptFiltered = await inspect({
      provider: "prompts",
      id: "inspect/alpha",
    });
    expect(promptFiltered.count).toBe(1);
    expect(promptFiltered.items).toEqual([
      { name: "inspect/alpha", order: 10 },
    ]);
    const promptMissing = await inspect({
      provider: "prompts",
      id: "inspect/missing",
    });
    expect(promptMissing.count).toBe(0);
    expect(promptMissing.items).toEqual([]);

    const routesByOwner = await inspect({
      provider: "routes",
      id: ACTIVE_PLUGIN,
    });
    expect(routesByOwner.count).toBeGreaterThanOrEqual(3);
    expect(routesByOwner.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner: ACTIVE_PLUGIN,
          method: "get",
          path: SECRET_PATH,
          enabled: true,
          surface: "route",
        }),
        expect.objectContaining({
          owner: ACTIVE_PLUGIN,
          surface: "controller",
        }),
        expect.objectContaining({
          owner: ACTIVE_PLUGIN,
          surface: "model",
        }),
      ])
    );
    expect(
      routesByOwner.items.some((route: any) => route.owner === "other-owner")
    ).toBe(false);
    const routeByPath = await inspect({
      provider: "routes",
      id: `GET ${SECRET_PATH}`,
    });
    expect(routeByPath.count).toBe(1);
    expect(routeByPath.items[0].path).toBe(SECRET_PATH);
    const missingRoute = await inspect({
      provider: "routes",
      id: "/wp7/missing",
    });
    expect(missingRoute.count).toBe(0);
    expect(missingRoute.items).toEqual([]);

    const configSummary = await inspect({
      provider: "config",
      detail: "summary",
    });
    expect(configSummary).toEqual(
      expect.objectContaining({
        provider: "config",
        detail: "summary",
        config: expect.any(Object),
      })
    );
    const configFull = await inspect({ provider: "config", detail: "full" });
    expect(configFull.detail).toBe("full");

    const pluginFiltered = await inspect({
      provider: "plugins",
      id: ACTIVE_PLUGIN,
    });
    expect(pluginFiltered.count).toBe(1);
    expect(pluginFiltered.items[0]).toEqual(
      expect.objectContaining({
        name: ACTIVE_PLUGIN,
        id: ACTIVE_PLUGIN,
        state: "active",
      })
    );
    expect(pluginFiltered.items[0]).not.toHaveProperty("manifest");
    const pluginById = await inspect({
      provider: "plugins",
      id: "wp7-inspect-inactive-id",
    });
    expect(pluginById.count).toBe(1);
    expect(pluginById.items[0]).toEqual(
      expect.objectContaining({
        name: INACTIVE_PLUGIN,
        id: "wp7-inspect-inactive-id",
        state: "inactive",
        capabilities: ["tools"],
        dependsOn: { [ACTIVE_PLUGIN]: "^1.0.0" },
        inject: ["harness-tools"],
      })
    );
    const missingPlugin = await inspect({
      provider: "plugins",
      id: "wp7-missing",
    });
    expect(missingPlugin.count).toBe(0);
    expect(missingPlugin.items).toEqual([]);

    const apiSummary = await inspect({
      provider: "api",
      id: FIXTURE_TOOL,
    });
    expect(apiSummary.provider).toBe("api");
    expect(apiSummary.id).toBe(FIXTURE_TOOL);
    expect(apiSummary.counts).toEqual(
      expect.objectContaining({
        tools: 1,
        skills: 0,
        prompts: 0,
      })
    );
    expect(apiSummary.tools).toEqual([
      {
        name: FIXTURE_TOOL,
        description: "Fixture probe tool",
        requiresApproval: false,
        hasParameters: true,
      },
    ]);
    const apiFull = await inspect({
      provider: "api",
      id: FIXTURE_TOOL,
      detail: "full",
    });
    expect(apiFull.tools[0]).toEqual(
      expect.objectContaining({
        name: FIXTURE_TOOL,
        parameters: expect.any(Object),
      })
    );
    expect(apiFull.tools[0]).not.toHaveProperty("hasParameters");

    const apiCommands = await inspect({
      provider: "api",
      detail: "summary",
    });
    expect(apiCommands.commands).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "wp7.run",
          pluginId: ACTIVE_PLUGIN,
          label: "/wp7.run",
          available: true,
        }),
        expect.objectContaining({
          id: "wp7.handler",
          pluginId: ACTIVE_PLUGIN,
          label: "/wp7.handler",
          available: true,
        }),
      ])
    );
    expect(apiCommands.counts.contributions).toBe(1);
    expect(apiCommands.contributions).toEqual([
      expect.objectContaining({
        kind: "command",
        id: "wp7.run",
        pluginId: ACTIVE_PLUGIN,
        title: "WP7 Run",
        label: "/wp7.run",
      }),
    ]);
    expect(apiCommands.contributions[0]).not.toHaveProperty("signature");
    const apiCommandsFull = await inspect({
      provider: "api",
      detail: "full",
    });
    expect(apiCommandsFull.contributions[0]).toEqual(
      expect.objectContaining({
        signature: "wp7.run()",
        parameters: { type: "object", properties: {} },
        data: expect.objectContaining({ category: "fixtures" }),
      })
    );
  });

  it("all runs every provider and returns results keyed by provider", async () => {
    const result = await inspect({ provider: "all" });
    expect(result.provider).toBe("all");
    expect(result.detail).toBe("summary");
    const expectedProviders = INSPECTOR_PROVIDER_IDS.filter(
      (id) => id !== "all"
    );
    expect(Object.keys(result.results).sort()).toEqual(
      [...expectedProviders].sort()
    );
    for (const providerId of expectedProviders) {
      expect(result.results[providerId]).toEqual(
        expect.objectContaining({
          provider: providerId,
          detail: "summary",
        })
      );
    }

    const filtered = await inspect({
      provider: "all",
      id: FIXTURE_TOOL,
      detail: "full",
    });
    expect(filtered.detail).toBe("full");
    expect(filtered.id).toBe(FIXTURE_TOOL);
    expect(filtered.results.tools.items).toHaveLength(1);
    expect(filtered.results.tools.items[0].parameters).toEqual(
      expect.any(Object)
    );
  });

  it("rejects invalid provider, detail, and id arguments with InspectorQueryError 400", async () => {
    const invalidProvider = await captureError(() =>
      tool.execute({ provider: "bogus" }, context())
    );
    expect(invalidProvider).toBeInstanceOf(HarnessError);
    expect((invalidProvider as any).code).toBe(400);
    expect(String((invalidProvider as any).message)).toContain(
      "InspectorQueryError"
    );
    expect(String((invalidProvider as any).message)).toContain("bogus");

    const invalidDetail = await captureError(() =>
      tool.execute(
        { provider: "tools", detail: "verbose" },
        context()
      )
    );
    expect(invalidDetail).toBeInstanceOf(HarnessError);
    expect((invalidDetail as any).code).toBe(400);
    expect(String((invalidDetail as any).message)).toContain(
      "InspectorQueryError"
    );
    expect(String((invalidDetail as any).message)).toContain("verbose");

    const invalidId = await captureError(() =>
      tool.execute({ provider: "tools", id: 42 }, context())
    );
    expect(invalidId).toBeInstanceOf(HarnessError);
    expect((invalidId as any).code).toBe(400);
    expect(String((invalidId as any).message)).toContain(
      "InspectorQueryError"
    );
    expect(String((invalidId as any).message)).toContain("string");

    expect(HARNESS_INSPECT_PARAMETERS.additionalProperties).toBe(false);
  });

  it("plugin full detail includes declared config, effect tree, surfaces, and owned routes/models/controllers", async () => {
    const result = await inspect({
      provider: "plugins",
      id: ACTIVE_PLUGIN,
      detail: "full",
    });
    expect(result.count).toBe(1);
    const plugin = result.items[0];

    expect(plugin.config).toEqual({
      schema: ACTIVE_PLUGIN_SCHEMA,
      defaults: {
        endpoint: "https://plugin.example.test/api",
        apiKey: REDACTED,
        webhook: `https://${REDACTED}@hooks.example.test/notify?token=${REDACTED}`,
      },
      volatile: ACTIVE_PLUGIN_VOLATILE,
    });
    expect(plugin.configSchema).toEqual(ACTIVE_PLUGIN_SCHEMA);
    expect(plugin.configDefaults).toEqual(plugin.config.defaults);
    expect(plugin.configVolatile).toEqual(ACTIVE_PLUGIN_VOLATILE);
    expect(plugin.manifest).toEqual(
      expect.objectContaining({
        apiVersion: 2,
        id: ACTIVE_PLUGIN,
        capabilities: ["tools"],
        config: plugin.config,
      })
    );

    expect(plugin.effectsTree.total).toBe(4);
    expect(plugin.effectsTree.groups).toEqual(
      expect.arrayContaining([
        {
          group: "alpha",
          count: 2,
          effects: [
            { label: "alpha-one", count: 1 },
            { label: "alpha-two", count: 1 },
          ],
        },
        {
          group: "beta",
          count: 1,
          effects: [{ label: "beta-one", count: 1 }],
        },
        expect.objectContaining({
          group: "secrets",
          count: 1,
          effects: [
            expect.objectContaining({
              label: expect.any(String),
              count: 1,
            }),
          ],
        }),
      ])
    );

    expect(plugin.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          owner: ACTIVE_PLUGIN,
          method: "get",
          path: SECRET_PATH,
          surface: "route",
          enabled: true,
        }),
      ])
    );
    expect(plugin.models).toHaveLength(1);
    expect(plugin.models[0]).toEqual(
      expect.objectContaining({
        owner: ACTIVE_PLUGIN,
        surface: "model",
        enabled: true,
      })
    );
    expect(plugin.controllers).toHaveLength(1);
    expect(plugin.controllers[0]).toEqual(
      expect.objectContaining({
        owner: ACTIVE_PLUGIN,
        surface: "controller",
        enabled: true,
      })
    );
    expect(plugin.bundles).toEqual(["wp7-active-bundle"]);
    expect(plugin.surfaces).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          surface: "tool",
          id: "wp7-surface-tool",
          pluginId: ACTIVE_PLUGIN,
          label: "WP7 Surface Tool",
        }),
        expect.objectContaining({
          surface: "widget",
          id: "wp7-surface-secret",
          pluginId: ACTIVE_PLUGIN,
        }),
      ])
    );

    const inactive = await inspect({
      provider: "plugins",
      id: INACTIVE_PLUGIN,
      detail: "full",
    });
    expect(inactive.items[0]).toEqual(
      expect.objectContaining({
        name: INACTIVE_PLUGIN,
        id: "wp7-inspect-inactive-id",
        config: null,
        configSchema: null,
        configDefaults: {},
        configVolatile: [],
        capabilities: ["tools"],
        dependsOn: { [ACTIVE_PLUGIN]: "^1.0.0" },
        inject: ["harness-tools"],
      })
    );
  });

  it("config provider returns redacted env config or only declared plugin config metadata", async () => {
    const effective = await inspect({ provider: "config" });
    expect(effective.provider).toBe("config");
    expect(effective.config).toEqual({
      harness: {
        llm: {
          provider: "mock",
          model: "fixture-model",
          apiKey: REDACTED,
        },
      },
      persistence: { adapter: "ram" },
      database: {
        dsn: `postgres://${REDACTED}@db.example.test/app`,
        token: REDACTED,
      },
    });
    expect(JSON.stringify(effective)).not.toContain(ENV_API_KEY);
    expect(JSON.stringify(effective)).not.toContain(ENV_DB_PASSWORD);

    const pluginConfig = await inspect({
      provider: "config",
      id: ACTIVE_PLUGIN,
    });
    expect(pluginConfig).toEqual({
      provider: "config",
      id: ACTIVE_PLUGIN,
      detail: "summary",
      found: true,
      plugin: { name: ACTIVE_PLUGIN, id: ACTIVE_PLUGIN },
      available: true,
      schema: ACTIVE_PLUGIN_SCHEMA,
      defaults: {
        endpoint: "https://plugin.example.test/api",
        apiKey: REDACTED,
        webhook: `https://${REDACTED}@hooks.example.test/notify?token=${REDACTED}`,
      },
      volatile: ACTIVE_PLUGIN_VOLATILE,
      current: {
        endpoint: "https://plugin.example.test/api",
        apiKey: REDACTED,
        webhook: `https://${REDACTED}@hooks.example.test/notify?token=${REDACTED}`,
      },
      sessionId: "wp7-inspect-session",
    });
    expect(pluginConfig).not.toHaveProperty("config");
    const serializedPluginConfig = JSON.stringify(pluginConfig);
    expect(serializedPluginConfig).not.toContain(ENV_API_KEY);
    expect(serializedPluginConfig).not.toContain(PLUGIN_DEFAULT_SECRET);
    expect(serializedPluginConfig).not.toContain(PLUGIN_HOOK_PASSWORD);
    expect(serializedPluginConfig).not.toContain(PLUGIN_HOOK_TOKEN);

    const noConfig = await inspect({
      provider: "config",
      id: "wp7-inspect-inactive-id",
    });
    expect(noConfig).toEqual({
      provider: "config",
      id: "wp7-inspect-inactive-id",
      detail: "summary",
      found: true,
      plugin: {
        name: INACTIVE_PLUGIN,
        id: "wp7-inspect-inactive-id",
      },
      available: false,
      schema: null,
      defaults: null,
      volatile: [],
      sessionId: "wp7-inspect-session",
    });

    const missing = await inspect({
      provider: "config",
      id: "wp7-missing-plugin",
    });
    expect(missing).toEqual({
      provider: "config",
      id: "wp7-missing-plugin",
      detail: "summary",
      found: false,
      plugin: null,
      available: false,
      schema: null,
      defaults: null,
      volatile: [],
      sessionId: "wp7-inspect-session",
    });
  });

  it("redacts secret-shaped strings everywhere in provider results", async () => {
    const queries: Array<Record<string, any>> = [
      { provider: "tools" },
      { provider: "tools", detail: "full" },
      { provider: "skills", detail: "full" },
      { provider: "plugins", detail: "full" },
      { provider: "config" },
      { provider: "config", id: ACTIVE_PLUGIN },
      { provider: "api", detail: "full" },
      { provider: "all", detail: "full" },
    ];
    for (const args of queries) {
      const result = await inspect(args);
      const serialized = JSON.stringify(result);
      expect(serialized).toContain(REDACTED);
      for (const secret of RAW_SECRETS) {
        expect(serialized).not.toContain(secret);
      }
    }

    const failing = await inspect({
      provider: "plugins",
      id: FAILING_PLUGIN,
      detail: "full",
    });
    expect(failing.items[0].error).toEqual(expect.any(String));
    expect(failing.items[0].error).toContain(REDACTED);
    const serializedFailure = JSON.stringify(failing);
    expect(serializedFailure).not.toContain(FAILURE_BEARER_SECRET);
    expect(serializedFailure).not.toContain(FAILURE_URL_PASSWORD);
    expect(serializedFailure).not.toContain(FAILURE_SK_SECRET);

    const secretLabels = await inspect({
      provider: "plugins",
      id: ACTIVE_PLUGIN,
      detail: "full",
    });
    const serializedLabels = JSON.stringify(secretLabels);
    expect(serializedLabels).not.toContain(EFFECT_SECRET);
    expect(serializedLabels).not.toContain(SURFACE_SECRET);
    expect(serializedLabels).not.toContain("surface-pass");
  });

  it("provider queries are read-only", async () => {
    const capture = async () => ({
      skillsRevision: skills.revisionNumber(),
      tools: harness.tools.list().map((definition) => definition.name),
      sections: harness.prompts.listSections(),
      channels: harness.bus.listChannels(),
      pluginStatus: await harness.loader.status(),
      routes: pluginHttp.describeRoutes(),
      contributionRevision: harness.contributions.catalogRevision,
      commands: harness.loader.commands.entries(),
    });

    const before = await capture();
    const providerIds = INSPECTOR_PROVIDER_IDS.filter(
      (id) => id !== "all"
    );
    for (const provider of providerIds) {
      await inspect({ provider, detail: "full" });
      await inspect({ provider, detail: "summary" });
    }
    await inspect({ provider: "all", detail: "full" });
    await inspect({
      provider: "plugins",
      id: ACTIVE_PLUGIN,
      detail: "full",
    });
    await inspect({ provider: "config", id: ACTIVE_PLUGIN });
    const after = await capture();

    expect(after).toEqual(before);
  });

  it("bounds large collections and long strings", async () => {
    const bulkCount = 205;
    for (let index = 0; index < bulkCount; index += 1) {
      const name = `bulk_tool_${String(index).padStart(3, "0")}`;
      disposers.push(
        harness.tools.register(new DescribedProbeTool(name, "Bulk tool"))
      );
    }
    const longDescription = "x".repeat(6000);
    disposers.push(
      harness.tools.register(
        new DescribedProbeTool("inspect_long_tool", longDescription)
      )
    );

    const tools = await inspect({ provider: "tools" });
    expect(tools.count).toBeGreaterThanOrEqual(bulkCount + 1);
    expect(tools.truncated).toBe(true);
    expect(tools.items).toHaveLength(200);

    const longTool = await inspect({
      provider: "tools",
      id: "inspect_long_tool",
      detail: "full",
    });
    expect(longTool.count).toBe(1);
    expect(longTool.truncated).toBe(false);
    const description = longTool.items[0].description as string;
    expect(description.endsWith("…[truncated]")).toBe(true);
    expect(description.length).toBeLessThan(longDescription.length);
    expect(description.length).toBeLessThanOrEqual(4096 + "…[truncated]".length);

    const all = await inspect({ provider: "all", detail: "full" });
    expect(all.results.tools.truncated).toBe(true);
    expect(all.results.tools.items).toHaveLength(200);
  });
});
