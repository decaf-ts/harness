import "reflect-metadata";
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
import { resetPluginLoader, uniqueName } from "./wp2-support";
import { describe, it, expect, afterEach, vi, type Mock } from "vitest";

interface UpdateIsolationHarness {
  loader: PluginLoaderService;
  tools: ToolRegistry;
  http: PluginHttpRegistry;
  base: string;
  installRoot: string;
  sourceRoot: string;
}

interface UpdateIsolationPluginOptions {
  version: string;
  sentinelFile: string;
  alwaysFile: string;
  setupFile: string;
  registerFile: string;
  toolName: string;
  routePrefix: string;
  payload: string;
  dependsOn?: Record<string, string>;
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

interface PatchOverlayLoader {
  applyPatchOverlay(
    overlay: { enable?: string[]; disable?: string[]; uninstalled?: string[] },
    ...args: any[]
  ): Promise<PluginStatus[]>;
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

async function createUpdateIsolationHarness(
  options: { enabled?: string[]; disabled?: string[] } = {}
): Promise<UpdateIsolationHarness> {
  const base = await tempDir("harness-saa-4909-update-");
  const installRoot = join(base, "install");
  const sourceRoot = join(base, "source");
  await mkdir(installRoot, { recursive: true });
  await mkdir(sourceRoot, { recursive: true });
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
    },
    factory,
    registry
  );
  return { loader, tools, http, base, installRoot, sourceRoot };
}

async function writeTrustGatePlugin(
  directory: string,
  name: string,
  options: UpdateIsolationPluginOptions
): Promise<string> {
  await mkdir(directory, { recursive: true });
  const manifest: Record<string, unknown> = {
    apiVersion: 2,
    id: name,
    capabilities: ["tools", "controllers"],
    bundles: ["./bundle.mjs"],
  };
  if (options.dependsOn) manifest.dependsOn = options.dependsOn;
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version,
        private: true,
        type: "module",
        decaf: { plugin: manifest },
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
      `${options.payload}:module-evaluated`
    )});
export const trustGateDefinition = {
  id: ${JSON.stringify(`${name}-definition`)},
  setup() {
    writeFileSync(${JSON.stringify(options.setupFile)}, ${JSON.stringify(
      `${options.payload}:definition-setup`
    )});
  },
};
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  registerAlways(ctx) {
    writeFileSync(${JSON.stringify(options.alwaysFile)}, ${JSON.stringify(
      `${options.payload}:register-always`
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
    writeFileSync(${JSON.stringify(options.registerFile)}, ${JSON.stringify(
      `${options.payload}:register`
    )});
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(options.toolName)},
      description: "SAA-4909 update isolation fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "update-isolation-tool-ok"; },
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

function versionOptions(
  base: string,
  name: string,
  tag: string,
  version: string,
  dependsOn?: Record<string, string>
): UpdateIsolationPluginOptions {
  const prefix = `${tag}-${name}`;
  return {
    version,
    sentinelFile: join(base, `${prefix}.top-level`),
    alwaysFile: join(base, `${prefix}.always`),
    setupFile: join(base, `${prefix}.setup`),
    registerFile: join(base, `${prefix}.register`),
    toolName: `${name.replace(/-/g, "_")}_${tag.replace(/-/g, "_")}_tool`,
    routePrefix: `${name}-${tag}`,
    payload: `${name}:${tag}`,
    ...(dependsOn ? { dependsOn } : {}),
  };
}

function statusOf(
  statuses: PluginStatus[],
  name: string
): PluginStatus | undefined {
  return statuses.find((status) => status.name === name);
}

async function installFromSource(
  harness: UpdateIsolationHarness,
  name: string,
  options: UpdateIsolationPluginOptions
): Promise<string> {
  const sourceDirectory = join(harness.sourceRoot, name);
  await writeTrustGatePlugin(sourceDirectory, name, options);
  await harness.loader.install(sourceDirectory);
  return sourceDirectory;
}

async function expectReplacementNeverExecuted(
  harness: UpdateIsolationHarness,
  name: string,
  options: UpdateIsolationPluginOptions
): Promise<void> {
  expect(existsSync(options.sentinelFile)).toBe(false);
  expect(existsSync(options.alwaysFile)).toBe(false);
  expect(existsSync(options.setupFile)).toBe(false);
  expect(existsSync(options.registerFile)).toBe(false);
  expect(harness.tools.has(options.toolName)).toBe(false);
  expect(
    harness.http
      .describeRoutes()
      .filter((route) => route.owner === name)
  ).toEqual([]);
  for (const path of [
    `/${options.routePrefix}/regular`,
    `/${options.routePrefix}/always`,
  ]) {
    const result = await dispatch(harness.http, "GET", path);
    expect(result.response.statusCode).toBe(404);
  }
}

async function applyOverlay(
  harness: UpdateIsolationHarness,
  overlay: { enable?: string[]; disable?: string[] }
): Promise<PluginStatus[]> {
  const target = harness.loader as unknown as PatchOverlayLoader;
  if (typeof target.applyPatchOverlay !== "function") {
    throw new Error("PluginLoaderService.applyPatchOverlay is not available");
  }
  return target.applyPatchOverlay(overlay);
}

describe("plugin trust-gate update isolation regressions (SAA-4907 D4)", () => {
  let cleanup: UpdateIsolationHarness[] = [];

  afterEach(async () => {
    for (const harness of cleanup) {
      await removeDir(harness.base);
    }
    cleanup = [];
  });

  async function newHarness(options: {
    enabled?: string[];
    disabled?: string[];
  } = {}): Promise<UpdateIsolationHarness> {
    const harness = await createUpdateIsolationHarness(options);
    cleanup.push(harness);
    return harness;
  }

  it("update() after disable() never imports, sets up, or registers the disabled replacement", async () => {
    const name = uniqueName("trust-update-disabled");
    const harness = await newHarness({ enabled: [name] });
    const v1 = versionOptions(harness.base, name, "v1", "1.0.0");
    const v2 = versionOptions(harness.base, name, "v2", "2.0.0");
    const sourceDirectory = await installFromSource(harness, name, v1);
    const booted = statusOf(await harness.loader.activateAll(), name);
    expect(booted?.enabled).toBe(true);
    expect(booted?.state).toBe("active");
    expect(existsSync(v1.sentinelFile)).toBe(true);
    expect(existsSync(v1.alwaysFile)).toBe(true);
    expect(existsSync(v1.setupFile)).toBe(true);
    expect(existsSync(v1.registerFile)).toBe(true);

    const disabled = await harness.loader.disable(name);
    expect(disabled.enabled).toBe(false);

    await writeTrustGatePlugin(sourceDirectory, name, v2);
    const updated = await harness.loader.update(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(false);
    expect(updated.state).toBe("inactive");
    await expectReplacementNeverExecuted(harness, name, v2);
    const current = statusOf(await harness.loader.status(), name);
    expect(current?.enabled).toBe(false);
    expect(current?.state).toBe("inactive");
  });

  it("update() after setEnabled(false) never imports, sets up, or registers the disabled replacement", async () => {
    const name = uniqueName("trust-update-set-disabled");
    const harness = await newHarness({ enabled: [name] });
    const v1 = versionOptions(harness.base, name, "v1", "1.0.0");
    const v2 = versionOptions(harness.base, name, "v2", "2.0.0");
    const sourceDirectory = await installFromSource(harness, name, v1);
    const booted = statusOf(await harness.loader.activateAll(), name);
    expect(booted?.enabled).toBe(true);
    expect(existsSync(v1.sentinelFile)).toBe(true);

    const disabled = await harness.loader.setEnabled(name, false);
    expect(disabled.enabled).toBe(false);

    await writeTrustGatePlugin(sourceDirectory, name, v2);
    const updated = await harness.loader.update(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(false);
    expect(updated.state).toBe("inactive");
    await expectReplacementNeverExecuted(harness, name, v2);
  });

  it("update() after a patch-overlay disable never imports, sets up, or registers the disabled replacement", async () => {
    const name = uniqueName("trust-update-patch-disabled");
    const harness = await newHarness({ enabled: [name] });
    const v1 = versionOptions(harness.base, name, "v1", "1.0.0");
    const v2 = versionOptions(harness.base, name, "v2", "2.0.0");
    const sourceDirectory = await installFromSource(harness, name, v1);
    const booted = statusOf(await harness.loader.activateAll(), name);
    expect(booted?.enabled).toBe(true);
    expect(existsSync(v1.sentinelFile)).toBe(true);

    await applyOverlay(harness, { enable: [], disable: [name] });
    const afterOverlay = statusOf(await harness.loader.status(), name);
    expect(afterOverlay?.enabled).toBe(false);

    await writeTrustGatePlugin(sourceDirectory, name, v2);
    const updated = await harness.loader.update(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(false);
    expect(updated.state).toBe("inactive");
    await expectReplacementNeverExecuted(harness, name, v2);
  });

  it("update() after a dependent-plugin stop never resolves, imports, sets up, or registers while stopped", async () => {
    const providerName = uniqueName("trust-dep-provider");
    const dependentName = uniqueName("trust-dep-dependent");
    const harness = await newHarness({
      enabled: [providerName, dependentName],
    });
    const providerV1 = versionOptions(
      harness.base,
      providerName,
      "v1",
      "1.0.0"
    );
    const dependentV1 = versionOptions(
      harness.base,
      dependentName,
      "v1",
      "1.0.0",
      { [providerName]: "^1.0.0" }
    );
    const dependentV2 = versionOptions(
      harness.base,
      dependentName,
      "v2",
      "2.0.0",
      { [providerName]: "^1.0.0" }
    );
    await installFromSource(harness, providerName, providerV1);
    const dependentSource = await installFromSource(
      harness,
      dependentName,
      dependentV1
    );
    const booted = await harness.loader.activateAll();
    const providerBoot = statusOf(booted, providerName);
    const dependentBoot = statusOf(booted, dependentName);
    expect(providerBoot?.enabled).toBe(true);
    expect(dependentBoot?.enabled).toBe(true);
    expect(dependentBoot?.state).toBe("active");
    expect(existsSync(dependentV1.sentinelFile)).toBe(true);
    expect(existsSync(dependentV1.registerFile)).toBe(true);
    expect(harness.tools.has(dependentV1.toolName)).toBe(true);
    expect(
      (
        await dispatch(
          harness.http,
          "GET",
          `/${dependentV1.routePrefix}/regular`
        )
      ).response.statusCode
    ).toBe(200);

    const stoppedProvider = await harness.loader.setEnabled(
      providerName,
      false
    );
    expect(stoppedProvider.enabled).toBe(false);
    const stoppedDependent = statusOf(
      await harness.loader.status(),
      dependentName
    );
    expect(stoppedDependent?.enabled).toBe(false);
    expect(stoppedDependent?.state).toBe("pending");

    await writeTrustGatePlugin(
      dependentSource,
      dependentName,
      dependentV2
    );
    const updated = await harness.loader.update(dependentName);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(false);
    expect(updated.state).not.toBe("active");
    expect(harness.loader.isEnabled(dependentName)).toBe(false);
    await expectReplacementNeverExecuted(harness, dependentName, dependentV2);
  });
});
