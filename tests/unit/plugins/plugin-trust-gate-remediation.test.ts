import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { PluginHttpRegistry } from "../../../src/backend/plugins/PluginHttpRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type {
  BundleContext,
  InstalledPlugin,
  PluginStatus,
} from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import { resetPluginLoader } from "./wp2-support";
import { describe, it, expect, afterEach, vi, type Mock } from "vitest";

interface TrustGateHarness {
  loader: PluginLoaderService;
  tools: ToolRegistry;
  http: PluginHttpRegistry;
  base: string;
  installRoot: string;
}

interface TrustGatePluginOptions {
  sentinelFile: string;
  alwaysFile: string;
  toolName: string;
  routePrefix: string;
  version?: string;
  sentinelPayload?: string;
}

interface FakeResponse {
  statusCode: number;
  headersSent: boolean;
  headers: Record<string, string>;
  body?: unknown;
  ended: boolean;
  status: Mock;
  setHeader: Mock;
  json: Mock;
  end: Mock;
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    statusCode: 200,
    headersSent: false,
    headers: {},
    ended: false,
    status: vi.fn(),
    setHeader: vi.fn(),
    json: vi.fn(),
    end: vi.fn(),
  };
  response.status.mockImplementation((code: number) => {
    response.statusCode = code;
    return response;
  });
  response.setHeader.mockImplementation((key: string, value: string) => {
    response.headers[key] = value;
    return response;
  });
  response.json.mockImplementation((body: unknown) => {
    response.body = body;
    response.ended = true;
    return response;
  });
  response.end.mockImplementation((body?: unknown) => {
    if (typeof body !== "undefined") response.body = body;
    response.ended = true;
    return response;
  });
  return response;
}

async function dispatch(
  registry: PluginHttpRegistry,
  method: string,
  url: string
): Promise<{ response: FakeResponse; next: Mock }> {
  const response = fakeResponse();
  const next = vi.fn((error?: unknown) => {
    if (error) throw error;
    if (!response.headersSent && !response.ended) {
      response.status(404);
      response.end("Not Found");
    }
  });
  registry.middleware(
    {
      method,
      url,
      headers: {},
      params: {},
      query: {},
      body: undefined,
    } as any,
    response as any,
    next as any
  );
  for (let turn = 0; turn < 100; turn += 1) {
    if (response.ended || next.mock.calls.length > 0) break;
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { response, next };
}

async function createTrustGateHarness(options: {
  enabled?: string[];
  disabled?: string[];
  always?: string[];
} = {}): Promise<TrustGateHarness> {
  const base = await tempDir("harness-trust-gate-");
  const installRoot = join(base, "install");
  await mkdir(installRoot, { recursive: true });
  const tools = new ToolRegistry();
  tools.configure({ guardMode: "auto", workspaceRoot: base, maxConcurrent: 1 });
  const prompts = new SystemPromptService();
  const contributions = new ContributionRegistry();
  const registry = new HarnessRegistry();
  const bus = new EventBus();
  const loader = new PluginLoaderService();
  resetPluginLoader(loader);
  const http = new PluginHttpRegistry((name) => loader.isEnabled(name));
  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({
      plugin,
      tools,
      prompts,
      contributions,
      registry,
      bus,
      pluginHttp: http,
      registerRoute: (route: any) => http.registerRoute(plugin.name, route),
      skills: { registerProvider: () => () => undefined },
      effect: () => undefined,
    }) as unknown as BundleContext;
  loader.initialize(
    {
      roots: [installRoot],
      loadingMode: "npm",
      installRoot,
      enabled: options.enabled ?? [],
      disabled: options.disabled ?? [],
      ...(options.always !== undefined ? { always: [...options.always] } : {}),
    },
    factory,
    registry
  );
  return { loader, tools, http, base, installRoot };
}

async function writeTrustGatePlugin(
  directory: string,
  name: string,
  options: TrustGatePluginOptions
): Promise<string> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version ?? "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["tools", "controllers"],
            bundles: ["./bundle.mjs"],
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(options.sentinelFile)}, ${JSON.stringify(
      options.sentinelPayload ?? `${name}:module-evaluated`
    )});
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  registerAlways(ctx) {
    writeFileSync(${JSON.stringify(options.alwaysFile)}, ${JSON.stringify(
      `${name}:register-always`
    )});
    ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(`/${options.routePrefix}/always`)},
      handler(_request, response) {
        response.statusCode = 200;
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end("always-ok");
      },
    });
  },
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(options.toolName)},
      description: "Trust gate fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "trust-gate-tool-ok"; },
    }));
    ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(`/${options.routePrefix}/regular`)},
      handler(_request, response) {
        response.statusCode = 200;
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end("regular-ok");
      },
    });
  },
}];
`,
    "utf8"
  );
  return directory;
}

function uniqueName(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((status) => status.name === name);
}

function expectNeverExecuted(
  harness: TrustGateHarness,
  name: string,
  options: {
    sentinelFile: string;
    alwaysFile: string;
    toolName: string;
    routePrefix: string;
  }
): void {
  expect(existsSync(options.sentinelFile)).toBe(false);
  expect(existsSync(options.alwaysFile)).toBe(false);
  expect(harness.tools.has(options.toolName)).toBe(false);
  expect(
    harness.http
      .describeRoutes()
      .filter((route) => route.owner === name)
  ).toEqual([]);
}

async function expectRegularRoute404(
  harness: TrustGateHarness,
  routePrefix: string
): Promise<void> {
  for (const path of [`/${routePrefix}/regular`, `/${routePrefix}/always`]) {
    const result = await dispatch(harness.http, "GET", path);
    expect(result.response.statusCode).toBe(404);
    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.next.mock.calls[0][0]).toBeUndefined();
  }
}

describe("plugin trust-gate trust boundary regressions (SAA-4899/SAA-4904)", () => {
  let baseRoots: string[] = [];

  afterEach(async () => {
    for (const root of baseRoots) {
      await removeDir(root);
    }
    baseRoots = [];
  });

  async function newHarness(options: {
    enabled?: string[];
    disabled?: string[];
    always?: string[];
  } = {}): Promise<TrustGateHarness> {
    const harness = await createTrustGateHarness(options);
    baseRoots.push(harness.base);
    return harness;
  }

  it("does not evaluate or run registerAlways for a discovered but non-allowlisted plugin during boot/activateAll", async () => {
    const harness = await newHarness({ enabled: [] });
    const name = uniqueName("trust-gate-unlisted");
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const statuses = await harness.loader.activateAll();
    const status = statusOf(statuses, name);
    expect(status).toBeDefined();
    expect(status?.enabled).toBe(false);
    expect(status?.state).toBe("inactive");
    expect(harness.loader.isEnabled(name)).toBe(false);
    expectNeverExecuted(harness, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });
    await expectRegularRoute404(harness, routePrefix);
  });

  it.each([
    ["disabled only", [], ["PLUGIN_NAME"]],
    ["disabled wins over enabled", ["PLUGIN_NAME"], ["PLUGIN_NAME"]],
  ])(
    "does not evaluate or run registerAlways when plugins.disabled lists the discovered plugin (%s)",
    async (_label, enabledTemplate, disabledTemplate) => {
      const name = uniqueName("trust-gate-disabled");
      const enabled = enabledTemplate.map((entry) =>
        entry === "PLUGIN_NAME" ? name : entry
      );
      const disabled = disabledTemplate.map((entry) =>
        entry === "PLUGIN_NAME" ? name : entry
      );
      const harness = await newHarness({ enabled, disabled });
      const sentinelFile = join(harness.base, `${name}.top-level`);
      const alwaysFile = join(harness.base, `${name}.always`);
      const toolName = `${name.replace(/-/g, "_")}_tool`;
      const routePrefix = name;
      await writeTrustGatePlugin(join(harness.installRoot, name), name, {
        sentinelFile,
        alwaysFile,
        toolName,
        routePrefix,
      });

      const statuses = await harness.loader.activateAll();
      const status = statusOf(statuses, name);
      expect(status).toBeDefined();
      expect(status?.enabled).toBe(false);
      expect(status?.state).toBe("inactive");
      expectNeverExecuted(harness, name, {
        sentinelFile,
        alwaysFile,
        toolName,
        routePrefix,
      });
      await expectRegularRoute404(harness, routePrefix);
    }
  );

  it("does not evaluate or run registerAlways for a non-allowlisted plugin on reload", async () => {
    const harness = await newHarness({ enabled: [] });
    const name = uniqueName("trust-gate-unlisted-reload");
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    await harness.loader.activateAll();
    const reloaded = await harness.loader.reload(name);
    expect(reloaded.enabled).toBe(false);
    expect(reloaded.state).toBe("inactive");
    expectNeverExecuted(harness, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });
    await expectRegularRoute404(harness, routePrefix);
  });

  it("does not evaluate or run registerAlways for a disabled plugin on reload", async () => {
    const name = uniqueName("trust-gate-disabled-reload");
    const harness = await newHarness({
      enabled: [name],
      disabled: [name],
    });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    await harness.loader.activateAll();
    const reloaded = await harness.loader.reload(name);
    expect(reloaded.enabled).toBe(false);
    expect(reloaded.state).toBe("inactive");
    expectNeverExecuted(harness, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });
    await expectRegularRoute404(harness, routePrefix);
  });

  it("does not evaluate or run registerAlways for a non-allowlisted plugin on update", async () => {
    const harness = await newHarness({ enabled: [] });
    const name = uniqueName("trust-gate-unlisted-update");
    const sourceRoot = join(harness.base, "source");
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    const sourceDirectory = join(sourceRoot, name);
    await writeTrustGatePlugin(sourceDirectory, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
      version: "1.0.0",
    });

    const installed = await harness.loader.install(sourceDirectory);
    expect(installed.enabled).toBe(false);
    expect(existsSync(sentinelFile)).toBe(false);
    expect(existsSync(alwaysFile)).toBe(false);

    await harness.loader.activateAll();
    await writeTrustGatePlugin(sourceDirectory, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
      version: "2.0.0",
      sentinelPayload: `${name}:module-evaluated-v2`,
    });
    const updated = await harness.loader.update(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(false);
    expect(updated.state).toBe("inactive");
    expect(existsSync(sentinelFile)).toBe(false);
    expect(existsSync(alwaysFile)).toBe(false);
    expect(harness.tools.has(toolName)).toBe(false);
    await expectRegularRoute404(harness, routePrefix);
  });

  it("does not evaluate or run registerAlways for a disabled plugin on update", async () => {
    const harness = await newHarness({ enabled: [], disabled: ["disabled-update"] });
    const name = "disabled-update";
    const sourceRoot = join(harness.base, "source");
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    const sourceDirectory = join(sourceRoot, name);
    await writeTrustGatePlugin(sourceDirectory, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
      version: "1.0.0",
    });

    const installed = await harness.loader.install(sourceDirectory);
    expect(installed.enabled).toBe(false);
    expect(existsSync(sentinelFile)).toBe(false);
    await harness.loader.activateAll();
    await writeTrustGatePlugin(sourceDirectory, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
      version: "2.0.0",
      sentinelPayload: `${name}:module-evaluated-v2`,
    });
    const updated = await harness.loader.update(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(false);
    expect(updated.state).toBe("inactive");
    expect(existsSync(sentinelFile)).toBe(false);
    expect(existsSync(alwaysFile)).toBe(false);
    expect(harness.tools.has(toolName)).toBe(false);
    await expectRegularRoute404(harness, routePrefix);
  });

  it("resolves modules, runs registerAlways, and mounts routes/tools for an explicitly enabled allowlisted plugin", async () => {
    const name = uniqueName("trust-gate-enabled");
    const harness = await newHarness({ enabled: [name] });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const statuses = await harness.loader.activateAll();
    const status = statusOf(statuses, name);
    expect(status?.enabled).toBe(true);
    expect(status?.state).toBe("active");
    expect(existsSync(sentinelFile)).toBe(true);
    expect(existsSync(alwaysFile)).toBe(true);
    expect(harness.tools.has(toolName)).toBe(true);

    const regular = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/regular`
    );
    expect(regular.response.statusCode).toBe(200);
    expect(regular.response.body).toBe("regular-ok");
    const always = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/always`
    );
    expect(always.response.statusCode).toBe(200);
    expect(always.response.body).toBe("always-ok");
    expect(
      harness.http
        .describeRoutes()
        .filter((route) => route.owner === name)
        .map((route) => route.path)
        .sort()
    ).toEqual([`/${routePrefix}/always`, `/${routePrefix}/regular`].sort());
  });

  it("runs registerAlways and registers surfaces when an operator explicitly enables a discovered plugin", async () => {
    const name = uniqueName("trust-gate-explicit");
    const harness = await newHarness({ enabled: [] });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const enabled = await harness.loader.enable(name);
    expect(enabled.enabled).toBe(true);
    expect(enabled.state).toBe("active");
    expect(existsSync(sentinelFile)).toBe(true);
    expect(existsSync(alwaysFile)).toBe(true);
    expect(harness.tools.has(toolName)).toBe(true);
    const regular = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/regular`
    );
    expect(regular.response.statusCode).toBe(200);
    const always = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/always`
    );
    expect(always.response.statusCode).toBe(200);
  });

  it("always trust list alone never imports a discovered package or runs registerAlways", async () => {
    const name = uniqueName("trust-gate-always-unlisted");
    const harness = await newHarness({ enabled: [], always: [name] });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const statuses = await harness.loader.activateAll();
    const status = statusOf(statuses, name);
    expect(status?.enabled).toBe(false);
    expect(status?.state).toBe("inactive");
    expectNeverExecuted(harness, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });
    await expectRegularRoute404(harness, routePrefix);
  });

  it("respects the always trust list as a narrowing gate for an enabled plugin", async () => {
    const name = uniqueName("trust-gate-always-narrow");
    const harness = await newHarness({
      enabled: [name],
      always: ["some-other-plugin"],
    });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const statuses = await harness.loader.activateAll();
    const status = statusOf(statuses, name);
    expect(status?.enabled).toBe(true);
    expect(status?.state).toBe("active");
    expect(existsSync(sentinelFile)).toBe(true);
    expect(existsSync(alwaysFile)).toBe(false);
    expect(harness.tools.has(toolName)).toBe(true);
    const regular = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/regular`
    );
    expect(regular.response.statusCode).toBe(200);
    const always = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/always`
    );
    expect(always.response.statusCode).toBe(404);
    expect(always.next).toHaveBeenCalledTimes(1);
  });

  it("runs registerAlways only when the enabled plugin is also in the always trust list", async () => {
    const name = uniqueName("trust-gate-always-allowed");
    const harness = await newHarness({
      enabled: [name],
      always: [name],
    });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const statuses = await harness.loader.activateAll();
    const status = statusOf(statuses, name);
    expect(status?.enabled).toBe(true);
    expect(status?.state).toBe("active");
    expect(existsSync(sentinelFile)).toBe(true);
    expect(existsSync(alwaysFile)).toBe(true);
    expect(harness.tools.has(toolName)).toBe(true);
    const regular = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/regular`
    );
    expect(regular.response.statusCode).toBe(200);
    const always = await dispatch(
      harness.http,
      "GET",
      `/${routePrefix}/always`
    );
    expect(always.response.statusCode).toBe(200);
  });

  it("disabled wins even when the plugin is enabled and present in the always trust list", async () => {
    const name = uniqueName("trust-gate-always-disabled");
    const harness = await newHarness({
      enabled: [name],
      disabled: [name],
      always: [name],
    });
    const sentinelFile = join(harness.base, `${name}.top-level`);
    const alwaysFile = join(harness.base, `${name}.always`);
    const toolName = `${name.replace(/-/g, "_")}_tool`;
    const routePrefix = name;
    await writeTrustGatePlugin(join(harness.installRoot, name), name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });

    const statuses = await harness.loader.activateAll();
    const status = statusOf(statuses, name);
    expect(status?.enabled).toBe(false);
    expect(status?.state).toBe("inactive");
    expectNeverExecuted(harness, name, {
      sentinelFile,
      alwaysFile,
      toolName,
      routePrefix,
    });
    await expectRegularRoute404(harness, routePrefix);
  });
});
