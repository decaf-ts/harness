import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PluginLoadError } from "../../../src/shared/errors";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir } from "../core/tools/support";
import {
  REGISTER_COMMAND_BUNDLE,
  REGISTER_PANEL_BUNDLE,
  createPluginRoot,
  writeBundlePlugin,
  writeEntryPlugin,
} from "./fixture-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function probeToolBundle(name: string): string {
  return `export const bundles = [{
  name: "probe-tools-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(name)},
      description: "Test probe tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "capability tool ok"; },
    }));
  },
}];\n`;
}


const CAPABILITY_SCAN_ENTRY = `const { panel } = require("@decaf-ts/ui-decorators/plugin");

class CapScannedPanel {}
panel({
  id: "cap-scanned-panel",
  slot: "sidebar",
  title: "Capability Scanned Panel",
  component: "CapScannedPanel",
})(CapScannedPanel);

module.exports = { CapScannedPanel };
`;

function v2Manifest(
  id: string,
  capabilities: string[]
): Record<string, any> {
  return {
    apiVersion: 2,
    id,
    capabilities,
    bundles: ["./bundle.mjs"],
  };
}

describe("plugin capability enforcement (F4)", () => {
  let root: string;
  let toolName: string;
  let tools: ToolRegistry;
  let contributions: ContributionRegistry;
  let loader: PluginLoaderService;

  beforeEach(async () => {
    root = await createPluginRoot(".capabilities-");
    toolName = `cap_probe_${randomUUID().replace(/-/g, "")}`;
    tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot: root, maxConcurrent: 1 });
    contributions = new ContributionRegistry();
    loader = new PluginLoaderService();
    (loader as any).installed?.clear();
    (loader as any).installSources?.clear();
    (loader as any).config = {};
    loader.initialize(
      { roots: [root], installRoot: root, enabled: [], contributions },
      (plugin: InstalledPlugin) =>
        ({
          plugin,
          tools,
          registry: {} as any,
          prompts: {
            section: () => () => undefined,
            addContext: () => () => undefined,
            variable: () => () => undefined,
          },
          skills: { registerProvider: () => () => undefined },
        }) as unknown as BundleContext
    );

    await writeBundlePlugin(root, "cap-none-tools", {
      plugin: v2Manifest("cap-none-tools", []),
      bundleSource: probeToolBundle(toolName),
    });
    await writeEntryPlugin(root, "cap-none-scan", {
      id: "cap-none-scan",
      capabilities: [],
      entrySource: CAPABILITY_SCAN_ENTRY,
      entryFile: "entry.cjs",
    });
    await writeEntryPlugin(root, "cap-scan-panels", {
      id: "cap-scan-panels",
      capabilities: ["panels"],
      entrySource: CAPABILITY_SCAN_ENTRY,
      entryFile: "entry.cjs",
    });
    await writeBundlePlugin(root, "cap-panels-allow", {
      plugin: v2Manifest("cap-panels-allow", ["panels"]),
      bundleSource: REGISTER_PANEL_BUNDLE,
    });
    await writeBundlePlugin(root, "cap-panels-tools-denied", {
      plugin: v2Manifest("cap-panels-tools-denied", ["panels"]),
      bundleSource: probeToolBundle(toolName),
    });
    await writeBundlePlugin(root, "cap-panels-command-denied", {
      plugin: v2Manifest("cap-panels-command-denied", ["panels"]),
      bundleSource: REGISTER_COMMAND_BUNDLE,
    });
    await writeBundlePlugin(root, "cap-commands-allow", {
      plugin: v2Manifest("cap-commands-allow", ["commands"]),
      bundleSource: REGISTER_COMMAND_BUNDLE,
    });
    await writeBundlePlugin(root, "cap-tools-allow", {
      plugin: v2Manifest("cap-tools-allow", ["tools"]),
      bundleSource: probeToolBundle(toolName),
    });
    await writeBundlePlugin(root, "cap-tools-panels-denied", {
      plugin: v2Manifest("cap-tools-panels-denied", ["tools"]),
      bundleSource: REGISTER_PANEL_BUNDLE,
    });
    await writeBundlePlugin(root, "legacy-tools-allow", {
      plugin: { bundles: ["./bundle.mjs"] },
      bundleSource: probeToolBundle(toolName),
    });
    await writeBundlePlugin(root, "cap-unknown", {
      plugin: v2Manifest("cap-unknown", ["bogus-capability"]),
      bundleSource:
        'export const bundles = [{ name: "noop-bundle", register() {} }];\n',
    });
    await writeBundlePlugin(root, "cap-control-allow", {
      plugin: v2Manifest("cap-control-allow", ["control"]),
      bundleSource:
        'export const bundles = [{ name: "noop-bundle", register() {} }];\n',
    });
    await loader.status();
  });

  afterEach(async () => {
    loader.contributionRegistry.dispose();
    await removeDir(root);
  });

  it("fails activation and registers nothing when a capabilities:[] plugin calls tools.register", async () => {
    await expect(loader.activate("cap-none-tools")).rejects.toBeInstanceOf(
      PluginLoadError
    );
    expect(tools.has(toolName)).toBe(false);

    const status = (await loader.status()).find(
      (entry) => entry.name === "cap-none-tools"
    );
    expect(status?.enabled).toBe(false);
    expect(status?.error).toMatch(/capabilit/i);
  });

  it("does not register a decorator-scanned panel in a capabilities:[] plugin", async () => {
    const status = await loader.activate("cap-none-scan");
    expect(status.enabled).toBe(true);
    expect(
      contributions
        .catalog()
        .panels.some((panel) => panel.id === "cap-scanned-panel")
    ).toBe(false);
  });

  it("registers the same decorator-scanned panel when panels is declared", async () => {
    const status = await loader.activate("cap-scan-panels");
    expect(status.enabled).toBe(true);
    const panel = contributions
      .catalog()
      .panels.find((entry) => entry.id === "cap-scanned-panel");
    expect(panel).toBeDefined();
    expect(panel?.pluginId).toBe("cap-scan-panels");
  });

  it("allows registerPanel when panels is declared", async () => {
    const status = await loader.activate("cap-panels-allow");
    expect(status.enabled).toBe(true);
    const panel = contributions
      .catalog()
      .panels.find((entry) => entry.id === "cap-panel");
    expect(panel).toBeDefined();
    expect(panel?.pluginId).toBe("cap-panels-allow");
  });

  it("denies tools.register when only panels is declared", async () => {
    await expect(
      loader.activate("cap-panels-tools-denied")
    ).rejects.toBeInstanceOf(PluginLoadError);
    expect(tools.has(toolName)).toBe(false);
  });

  it("allows tools.register when tools is declared", async () => {
    const status = await loader.activate("cap-tools-allow");
    expect(status.enabled).toBe(true);
    expect(tools.has(toolName)).toBe(true);
  });

  it("denies registerPanel when only tools is declared", async () => {
    await expect(
      loader.activate("cap-tools-panels-denied")
    ).rejects.toBeInstanceOf(PluginLoadError);
    expect(
      contributions
        .catalog()
        .panels.some((panel) => panel.id === "cap-panel")
    ).toBe(false);
  });

  it("denies registerCommand when a v2 plugin only declares panels", async () => {
    await expect(
      loader.activate("cap-panels-command-denied")
    ).rejects.toBeInstanceOf(PluginLoadError);
    expect(
      loader.commands
        .entries()
        .some((entry) => entry.id === "cap.command")
    ).toBe(false);
    expect(
      loader.commands.handlerFor("cap.command", "cap-panels-command-denied")
    ).toBeUndefined();

    const status = (await loader.status()).find(
      (entry) => entry.name === "cap-panels-command-denied"
    );
    expect(status?.enabled).toBe(false);
    expect(status?.error).toMatch(/capabilit/i);
  });

  it("allows registerCommand when the commands capability is declared", async () => {
    const status = await loader.activate("cap-commands-allow");
    expect(status.enabled).toBe(true);
    expect(
      typeof loader.commands.handlerFor("cap.command", "cap-commands-allow")
    ).toBe("function");
  });

  it("keeps legacy v1 bundle manifests working with full grants", async () => {
    const status = await loader.activate("legacy-tools-allow");
    expect(status.enabled).toBe(true);
    expect(tools.has(toolName)).toBe(true);
  });

  it("rejects a v2 manifest declaring an unknown capability", async () => {
    await expect(loader.activate("cap-unknown")).rejects.toBeInstanceOf(
      PluginLoadError
    );
    const status = (await loader.status()).find(
      (entry) => entry.name === "cap-unknown"
    );
    expect(status?.enabled).toBe(false);
    expect(status?.error).toMatch(/unknown v2 capability/i);
  });

  it("accepts the control capability on a v2 manifest", async () => {
    const status = await loader.activate("cap-control-allow");
    expect(status.enabled).toBe(true);
    expect(status.capabilities).toContain("control");
  });
});
