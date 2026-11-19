import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { HarnessError, PluginLoadError } from "../../../src/core/errors";
import { SystemPromptService } from "../../../src/core/prompt/SystemPromptService";
import { SessionLogService } from "../../../src/core/session/SessionLogService";
import { ToolRegistry } from "../../../src/core/tools/ToolRegistry";
import {
  HARNESS_PLUGINS_TOOL_NAME,
  HarnessPluginsTool,
  registerHarnessPluginsTool,
} from "../../../src/plugins/tools/harness-plugins.tool";
import { PluginLoaderService } from "../../../src/plugins/PluginLoaderService";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/plugins/types";
import {
  removeDir,
  tempDir,
  toolCall,
} from "../core/tools/support";

const FIXTURE_TOOL = "harness_plugins_fixture_tool";
const FIXTURE_SECTION = "harness-plugins-fixture:section";

interface FixtureOptions {
  manifest: "valid" | "missing" | "malformed";
}

async function writePluginFixture(
  directory: string,
  name: string,
  options: FixtureOptions = { manifest: "valid" }
): Promise<string> {
  await mkdir(directory, { recursive: true });
  const manifest: Record<string, any> = {
    name,
    version: "1.0.0",
    private: true,
    type: "module",
  };
  if (options.manifest === "valid") {
    manifest.decaf = { harness: { plugin: { bundles: ["./bundle.mjs"] } } };
  }
  if (options.manifest === "malformed") {
    manifest.decaf = { harness: { plugin: {} } };
  }
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `export const bundles = [{
  name: "${name}-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: "${FIXTURE_TOOL}",
      description: "Fixture tool installed by a local harness plugin",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() {
        return "fixture-plugin-ok";
      },
    }));
    ctx.effect(ctx.prompts.section({
      name: "${FIXTURE_SECTION}",
      order: -500,
      text: "HARNESS PLUGINS FIXTURE SECTION",
    }));
  },
}];
`,
    "utf8"
  );
  return directory;
}

async function stagingDirectories(root: string): Promise<string[]> {
  const entries = await readdir(root).catch(() => [] as string[]);
  return entries.filter((entry) => entry.startsWith(".staging-"));
}

describe("harness_plugins: local install round-trip without a registry", () => {
  let base: string;
  let installRoot: string;
  let tools: ToolRegistry;
  let prompts: SystemPromptService;
  let sessions: SessionLogService;
  let loader: PluginLoaderService;
  let adapterAlias: string;

  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({ plugin, tools, prompts }) as unknown as BundleContext;

  beforeEach(async () => {
    base = await tempDir("harness-plugins-unit-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: base,
      maxConcurrent: 1,
    });
    prompts = new SystemPromptService();
    sessions = new SessionLogService();
    adapterAlias = `harness-plugins-unit-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    loader = new PluginLoaderService();
    loader.initialize(
      { roots: [installRoot], installRoot, enabled: [] },
      factory
    );
  });

  afterEach(async () => {
    Adapter.unregister(adapterAlias);
    await removeDir(base);
  });

  it("installs a local fixture disabled, enables effects, unwinds them and removes the package", async () => {
    const source = await writePluginFixture(
      join(base, "fixture-source"),
      "harness-self-managed-fixture"
    );
    const target = join(installRoot, "harness-self-managed-fixture");

    const installed = await loader.install(source);
    expect(installed.name).toBe("harness-self-managed-fixture");
    expect(installed.enabled).toBe(false);
    expect(installed.directory).toBe(target);
    expect(installed.trustModel).toBeDefined();
    expect(tools.has(FIXTURE_TOOL)).toBe(false);
    await expect(access(target)).resolves.toBeUndefined();

    const enabled = await loader.enable("harness-self-managed-fixture");
    expect(enabled.enabled).toBe(true);
    expect(tools.has(FIXTURE_TOOL)).toBe(true);
    expect(prompts.listSections().map((section) => section.name)).toContain(
      FIXTURE_SECTION
    );

    const disabled = await loader.disable("harness-self-managed-fixture");
    expect(disabled.enabled).toBe(false);
    expect(tools.has(FIXTURE_TOOL)).toBe(false);
    expect(prompts.listSections().map((section) => section.name)).not.toContain(
      FIXTURE_SECTION
    );

    const removed = await loader.remove("harness-self-managed-fixture");
    expect(removed.enabled).toBe(false);
    expect(removed.bundles).toEqual([]);
    await expect(access(target)).rejects.toBeDefined();
  });

  it("rejects a local package without the decaf.harness.plugin manifest and leaves no target or staging tree", async () => {
    const source = await writePluginFixture(
      join(base, "invalid-source"),
      "harness-invalid-manifest",
      { manifest: "missing" }
    );

    await expect(loader.install(source)).rejects.toBeInstanceOf(
      PluginLoadError
    );
    await expect(
      access(join(installRoot, "harness-invalid-manifest"))
    ).rejects.toBeDefined();
    expect(await stagingDirectories(installRoot)).toEqual([]);
  });

  it("rolls back a failed duplicate install without leaving a staging tree or replacing the target", async () => {
    const source = await writePluginFixture(
      join(base, "duplicate-source"),
      "harness-duplicate-fixture"
    );
    const target = join(installRoot, "harness-duplicate-fixture");
    await loader.install(source);
    const original = await readFile(join(target, "package.json"), "utf8");

    await expect(loader.install(source)).rejects.toBeInstanceOf(
      PluginLoadError
    );
    expect(await readFile(join(target, "package.json"), "utf8")).toBe(original);
    expect(await stagingDirectories(installRoot)).toEqual([]);
    await loader.remove("harness-duplicate-fixture");
  });

  it("runs list/install/enable/disable/remove through the guarded tool and denies under guard mode never", async () => {
    const source = await writePluginFixture(
      join(base, "tool-source"),
      "harness-tool-fixture"
    );
    const registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot: base,
      maxConcurrent: 1,
    });
    const dispose = registerHarnessPluginsTool(registry, loader);
    const session = await sessions.createSession({ title: "plugin tool" });

    try {
      expect(new HarnessPluginsTool(loader).requiresApproval).toBe(true);

      const [listed] = await registry.execute(session.sessionId, [
        toolCall("plugins-list-1", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(listed.isError).toBe(false);
      expect(JSON.parse(listed.content).action).toBe("list");

      const [installed] = await registry.execute(session.sessionId, [
        toolCall("plugins-install", HARNESS_PLUGINS_TOOL_NAME, {
          action: "install",
          target: source,
        }),
      ]);
      expect(installed.isError).toBe(false);
      expect(JSON.parse(installed.content).plugin).toMatchObject({
        name: "harness-tool-fixture",
        enabled: false,
      });

      const [enabled] = await registry.execute(session.sessionId, [
        toolCall("plugins-enable", HARNESS_PLUGINS_TOOL_NAME, {
          action: "enable",
          target: "harness-tool-fixture",
        }),
      ]);
      expect(enabled.isError).toBe(false);
      expect(JSON.parse(enabled.content).plugin.enabled).toBe(true);
      expect(tools.has(FIXTURE_TOOL)).toBe(true);

      const [disabled] = await registry.execute(session.sessionId, [
        toolCall("plugins-disable", HARNESS_PLUGINS_TOOL_NAME, {
          action: "disable",
          target: "harness-tool-fixture",
        }),
      ]);
      expect(disabled.isError).toBe(false);
      expect(JSON.parse(disabled.content).plugin.enabled).toBe(false);
      expect(tools.has(FIXTURE_TOOL)).toBe(false);

      const [removed] = await registry.execute(session.sessionId, [
        toolCall("plugins-remove", HARNESS_PLUGINS_TOOL_NAME, {
          action: "remove",
          target: "harness-tool-fixture",
        }),
      ]);
      expect(removed.isError).toBe(false);
      expect(JSON.parse(removed.content).plugin.enabled).toBe(false);
      await expect(
        access(join(installRoot, "harness-tool-fixture"))
      ).rejects.toBeDefined();

      registry.configure({ guardMode: "never" });
      const [denied] = await registry.execute(session.sessionId, [
        toolCall("plugins-list-denied", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(denied.isError).toBe(true);
      expect(denied.error?.code).toBe("APPROVAL_REJECTED");
    } finally {
      dispose();
    }
  });
});

describe("harness_plugins: install hardening (F1 path escape, F2 option/registry)", () => {
  let base: string;
  let installRoot: string;
  let loader: PluginLoaderService;

  const factory = (): BundleContext =>
    ({}) as unknown as BundleContext;

  beforeEach(async () => {
    base = await tempDir("harness-plugins-hardening-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
    loader = new PluginLoaderService();
    loader.initialize({ roots: [installRoot], installRoot, enabled: [] }, factory);
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("rejects a local package whose name escapes the install root (F1)", async () => {
    const source = await writePluginFixture(
      join(base, "escape-source"),
      "../../escape-target"
    );

    const error = await loader
      .install(source)
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PluginLoadError);
    expect((error as Error).message).toMatch(
      /Invalid plugin package name|outside the install root/
    );
    await expect(
      access(join(installRoot, "..", "..", "escape-target"))
    ).rejects.toBeDefined();
    await expect(access(join(base, "..", "escape-target"))).rejects.toBeDefined();
    expect(await stagingDirectories(installRoot)).toEqual([]);
  });

  it("installs a valid scoped package to <installRoot>/@scope/plugin (F1)", async () => {
    const source = await writePluginFixture(
      join(base, "scoped-source"),
      "@scope/plugin"
    );
    const target = join(installRoot, "@scope", "plugin");

    const installed = await loader.install(source);

    expect(installed.name).toBe("@scope/plugin");
    expect(installed.directory).toBe(target);
    await expect(access(target)).resolves.toBeUndefined();
    expect(await stagingDirectories(installRoot)).toEqual([]);
  });

  it("rejects an option-like install spec (F2)", async () => {
    const error = await loader
      .install("--registry=http://evil.example.com")
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PluginLoadError);
    expect((error as Error).message).toMatch(/option-like/);
    expect(await stagingDirectories(installRoot)).toEqual([]);
  });

  it("rejects an option-like tool target with a HarnessError (F2)", async () => {
    const tool = new HarnessPluginsTool(loader);
    const context = {
      sessionId: "hardening-session",
      workspaceRoot: base,
      workingDirectory: base,
    };

    const error = await tool
      .execute({ action: "install", target: "--flag" }, context)
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(400);
    expect((error as Error).message).toMatch(/option-like/);
  });

  it("rejects a credentialed registry without leaking the password, before any npm call (F2)", async () => {
    const secret = "sup3r-secret";
    const error = await loader
      .install("harness-remote-plugin", {
        registry: `https://user:${secret}@registry.example.com`,
      })
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PluginLoadError);
    expect((error as Error).message).toMatch(/must not embed credentials/);
    expect((error as Error).message).not.toContain(secret);
    expect(await stagingDirectories(installRoot)).toEqual([]);
  });

  it("rejects a non-http(s) registry before any npm call (F2)", async () => {
    const error = await loader
      .install("harness-remote-plugin", {
        registry: "ftp://registry.example.com",
      })
      .then(() => undefined)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PluginLoadError);
    expect((error as Error).message).toMatch(/must use http or https/);
    expect(await stagingDirectories(installRoot)).toEqual([]);
  });
});
