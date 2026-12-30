import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { HarnessError, PluginLoadError } from "../../../src/shared/errors";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  HARNESS_PLUGINS_TOOL_NAME,
  HarnessPluginsTool,
  registerHarnessPluginsTool,
} from "../../../src/backend/plugins/tools/harness-plugins.tool";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/backend/plugins/types";
import {
  removeDir,
  tempDir,
  toolCall,
} from "../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const FIXTURE_TOOL = "harness_plugins_fixture_tool";
const FIXTURE_SECTION = "harness-plugins-fixture:section";

interface FixtureOptions {
  manifest: "valid" | "missing" | "malformed";
  version?: string;
  toolName?: string;
  sectionName?: string;
  bundleFile?: string;
  localUserOnly?: boolean;
  manifestConfig?: Record<string, unknown>;
}

async function writePluginFixture(
  directory: string,
  name: string,
  options: FixtureOptions = { manifest: "valid" }
): Promise<string> {
  await mkdir(directory, { recursive: true });
  const version = options.version ?? "1.0.0";
  const toolName = options.toolName ?? FIXTURE_TOOL;
  const sectionName = options.sectionName ?? FIXTURE_SECTION;
  const bundleFile = options.bundleFile ?? "bundle.mjs";
  const manifest: Record<string, any> = {
    name,
    version,
    private: true,
    type: "module",
  };
  if (options.manifest === "valid") {
    manifest.decaf = {
      plugin: {
        bundles: [`./${bundleFile}`],
        ...(options.localUserOnly === true ? { localUserOnly: true } : {}),
        ...(options.manifestConfig ? { config: options.manifestConfig } : {}),
      },
    };
  }
  if (options.manifest === "malformed") {
    manifest.decaf = { plugin: {} };
  }
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
  await writeFile(
    join(directory, bundleFile),
    `export const bundles = [{
  name: "${name}-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: "${toolName}",
      description: "Fixture tool installed by a local harness plugin",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() {
        return "fixture-plugin-ok";
      },
    }));
    ctx.effect(ctx.prompts.section({
      name: "${sectionName}",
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
    ({
      plugin,
      tools,
      prompts,
      skills: { registerProvider: () => () => undefined },
    }) as unknown as BundleContext;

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

    expect({
      installed: installed.bundles,
      enabled: enabled.bundles,
      disabled: disabled.bundles,
    }).toEqual({
      installed: [],
      enabled: ["harness-self-managed-fixture-bundle"],
      disabled: [],
    });

    const removed = await loader.remove("harness-self-managed-fixture");
    expect(removed.enabled).toBe(false);
    expect(removed.bundles).toEqual([]);
    await expect(access(target)).rejects.toBeDefined();
  });

  it("refuses harness_plugins mutations for local-user-only plugins", async () => {
    const name = "harness-local-only-fixture";
    const source = await writePluginFixture(join(base, "local-only-source"), name, {
      manifest: "valid",
      localUserOnly: true,
      manifestConfig: {
        schema: {
          type: "object",
          properties: { note: { type: "string" } },
          additionalProperties: false,
        },
        defaults: { note: "initial" },
      },
    });
    await loader.install(source);
    expect((loader.manifestFor(name) as Record<string, unknown> | undefined)?.["localUserOnly"]).toBe(true);
    const tool = new HarnessPluginsTool(loader);
    const context = { sessionId: "local-only-session", workspaceRoot: base } as any;
    for (const args of [
      { action: "update_config", target: name, config: { note: "changed" } },
      { action: "update", target: name },
      { action: "install", target: name },
      { action: "enable", target: name },
      { action: "disable", target: name },
      { action: "remove", target: name },
    ]) {
      const failure = await tool.execute(args, context).catch((error) => error);
      expect(failure).toBeInstanceOf(HarnessError);
      expect((failure as HarnessError).code).toBe(403);
      expect(String((failure as Error).message)).toContain("local user");
    }
    const status = (await loader.status()).find((entry) => entry.name === name);
    expect(status?.enabled).toBe(false);
    expect(loader.currentConfig(name)).toEqual({ note: "initial" });
    const pathFailure = await tool
      .execute({ action: "install", target: source }, context)
      .catch((error) => error);
    expect(pathFailure).toBeInstanceOf(HarnessError);
    expect((pathFailure as HarnessError).code).toBe(403);
    expect(String((pathFailure as Error).message)).toContain("local user");
    const listed = await tool.execute({ action: "list" }, context);
    expect(listed.content).toContain(name);
  });

  it("exposes manifest-declared redaction-exempt config keys without leaking secrets", async () => {
    const name = "harness-redaction-exempt-fixture";
    const source = await writePluginFixture(join(base, "redaction-exempt-source"), name, {
      manifest: "valid",
      manifestConfig: {
        schema: {
          type: "object",
          properties: {
            apiKey: { type: "string" },
            secretEnv: { type: "string" },
          },
          additionalProperties: false,
        },
        defaults: {
          apiKey: "sk-default-secret-1234567890",
          secretEnv: "MY_WEBHOOK_SECRET",
        },
        redactExempt: ["secretEnv"],
      },
    });
    await loader.install(source);
    const status = (await loader.status()).find((entry) => entry.name === name);
    expect(status?.config?.current?.["apiKey"]).toBe("***redacted***");
    expect(status?.config?.current?.["secretEnv"]).toBe("MY_WEBHOOK_SECRET");
  });

  it("preserves an enabled plugin's active state across a successful update and unwinds the previous registration", async () => {
    const name = "harness-update-fixture";
    const source = join(base, "update-source");
    const toolV1 = "harness_update_fixture_tool_v1";
    const toolV2 = "harness_update_fixture_tool_v2";
    const sectionV1 = "harness-update-fixture:v1";
    const sectionV2 = "harness-update-fixture:v2";

    await writePluginFixture(source, name, {
      manifest: "valid",
      version: "1.0.0",
      toolName: toolV1,
      sectionName: sectionV1,
    });

    const installed = await loader.install(source);
    expect(installed.version).toBe("1.0.0");
    expect(installed.enabled).toBe(false);

    const enabled = await loader.enable(name);
    expect(enabled.enabled).toBe(true);
    expect(tools.has(toolV1)).toBe(true);
    expect(tools.has(toolV2)).toBe(false);
    expect(prompts.listSections().map((section) => section.name)).toContain(
      sectionV1
    );

    await writePluginFixture(source, name, {
      manifest: "valid",
      version: "2.0.0",
      toolName: toolV2,
      sectionName: sectionV2,
      bundleFile: "bundle.v2.mjs",
    });

    const updated = await loader.update(name);

    expect(updated.name).toBe(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(true);
    expect(tools.has(toolV1)).toBe(false);
    expect(tools.has(toolV2)).toBe(true);
    const sections = prompts.listSections().map((section) => section.name);
    expect(sections).not.toContain(sectionV1);
    expect(sections).toContain(sectionV2);

    const status = (await loader.status()).find((entry) => entry.name === name);
    expect(status?.version).toBe("2.0.0");
    expect(status?.enabled).toBe(true);
  });

  it("loads the new bundle across an update that keeps the same entry filename (SAA-3100)", async () => {
    const name = "harness-update-same-entry-fixture";
    const source = join(base, "update-same-entry-source");
    const toolV1 = "harness_update_same_entry_tool_v1";
    const toolV2 = "harness_update_same_entry_tool_v2";
    const sectionV1 = "harness-update-same-entry-fixture:v1";
    const sectionV2 = "harness-update-same-entry-fixture:v2";

    await writePluginFixture(source, name, {
      manifest: "valid",
      version: "1.0.0",
      toolName: toolV1,
      sectionName: sectionV1,
    });

    const installed = await loader.install(source);
    expect(installed.version).toBe("1.0.0");
    expect(installed.enabled).toBe(false);

    const enabled = await loader.enable(name);
    expect(enabled.enabled).toBe(true);
    expect(tools.has(toolV1)).toBe(true);
    expect(tools.has(toolV2)).toBe(false);
    expect(prompts.listSections().map((section) => section.name)).toContain(
      sectionV1
    );

    await writePluginFixture(source, name, {
      manifest: "valid",
      version: "2.0.0",
      toolName: toolV2,
      sectionName: sectionV2,
    });

    const updated = await loader.update(name);

    expect(updated.name).toBe(name);
    expect(updated.version).toBe("2.0.0");
    expect(updated.enabled).toBe(true);
    expect(tools.has(toolV1)).toBe(false);
    expect(tools.has(toolV2)).toBe(true);
    const sections = prompts.listSections().map((section) => section.name);
    expect(sections).not.toContain(sectionV1);
    expect(sections).toContain(sectionV2);

    const status = (await loader.status()).find((entry) => entry.name === name);
    expect(status?.version).toBe("2.0.0");
    expect(status?.enabled).toBe(true);

    await loader.disable(name);
    expect(tools.has(toolV2)).toBe(false);
    expect(prompts.listSections().map((section) => section.name)).not.toContain(
      sectionV2
    );

    const reenabled = await loader.enable(name);
    expect(reenabled.enabled).toBe(true);
    expect(tools.has(toolV2)).toBe(true);
    expect(prompts.listSections().map((section) => section.name)).toContain(
      sectionV2
    );
  });

  it("rejects a local package without the decaf.plugin manifest and leaves no target or staging tree", async () => {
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
      const [listedUnderNever] = await registry.execute(session.sessionId, [
        toolCall("plugins-list-never", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(listedUnderNever.isError).toBe(false);
      expect(JSON.parse(listedUnderNever.content).action).toBe("list");

      const [denied] = await registry.execute(session.sessionId, [
        toolCall("plugins-enable-denied", HARNESS_PLUGINS_TOOL_NAME, {
          action: "enable",
          target: "harness-tool-fixture",
        }),
      ]);
      expect(denied.isError).toBe(true);
      expect(denied.error?.code).toBe("APPROVAL_REJECTED");
    } finally {
      dispose();
    }
  });

  it("requires approval for mutating actions but not list across guard modes", async () => {
    const registry = new ToolRegistry();
    const session = await sessions.createSession({ title: "approval predicate" });
    const dispose = registerHarnessPluginsTool(registry, loader);
    const tool = new HarnessPluginsTool(loader);
    expect(tool.requiresApproval).toBe(true);
    expect(tool.requiresApprovalFor?.({ action: "list" })).toBe(false);
    expect(tool.requiresApprovalFor?.({ action: "enable" })).toBe(true);
    const approvalTool = tool.definition();
    expect(approvalTool.requiresApproval).toBe(true);
    expect(approvalTool.requiresApprovalFor?.({ action: "list" })).toBe(false);

    try {
      registry.configure({
        guardMode: "auto",
        workspaceRoot: base,
        maxConcurrent: 1,
      });
      const autoList = await registry.execute(session.sessionId, [
        toolCall("predicate-auto-list", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(autoList[0].isError).toBe(false);

      const approvals: string[] = [];
      registry.configure({
        guardMode: "ask",
        workspaceRoot: base,
        maxConcurrent: 1,
        approvalHandler: (request) => {
          approvals.push(request.call.id);
          return true;
        },
      });
      const askList = await registry.execute(session.sessionId, [
        toolCall("predicate-ask-list", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(askList[0].isError).toBe(false);
      expect(approvals).toEqual([]);
      const askEnable = await registry.execute(session.sessionId, [
        toolCall("predicate-ask-enable", HARNESS_PLUGINS_TOOL_NAME, {
          action: "enable",
          target: "missing-plugin",
        }),
      ]);
      expect(approvals).toEqual(["predicate-ask-enable"]);
      expect(askEnable[0].error?.code).not.toBe("APPROVAL_REJECTED");
      expect(askEnable[0].error?.code).not.toBe("APPROVAL_UNAVAILABLE");

      registry.configure({
        guardMode: "ask",
        workspaceRoot: base,
        maxConcurrent: 1,
        approvalHandler: undefined,
      });
      const unavailableList = await registry.execute(session.sessionId, [
        toolCall("predicate-ask-list-no-handler", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(unavailableList[0].isError).toBe(false);
      const unavailableEnable = await registry.execute(session.sessionId, [
        toolCall(
          "predicate-ask-enable-no-handler",
          HARNESS_PLUGINS_TOOL_NAME,
          { action: "enable", target: "missing-plugin" }
        ),
      ]);
      expect(unavailableEnable[0].isError).toBe(true);
      expect(unavailableEnable[0].error?.code).toBe("APPROVAL_UNAVAILABLE");

      registry.configure({
        guardMode: "never",
        workspaceRoot: base,
        maxConcurrent: 1,
      });
      const neverList = await registry.execute(session.sessionId, [
        toolCall("predicate-never-list", HARNESS_PLUGINS_TOOL_NAME, {
          action: "list",
        }),
      ]);
      expect(neverList[0].isError).toBe(false);
      const neverEnable = await registry.execute(session.sessionId, [
        toolCall("predicate-never-enable", HARNESS_PLUGINS_TOOL_NAME, {
          action: "enable",
          target: "missing-plugin",
        }),
      ]);
      expect(neverEnable[0].isError).toBe(true);
      expect(neverEnable[0].error?.code).toBe("APPROVAL_REJECTED");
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
    ({
      tools: { register: () => () => undefined },
      prompts: {
        section: () => () => undefined,
        addContext: () => () => undefined,
        variable: () => () => undefined,
      },
      skills: { registerProvider: () => () => undefined },
    }) as unknown as BundleContext;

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
