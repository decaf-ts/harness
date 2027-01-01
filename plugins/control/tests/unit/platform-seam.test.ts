import "reflect-metadata";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import semver from "semver";
import { ControlService } from "../../src/backend/services/ControlService.js";
import { ControlController } from "../../src/backend/http/ControlController.js";
import { controlBundle } from "../../src/backend/bundle.js";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry.js";
import { createPluginContext } from "../../../../src/backend/plugins/contributions/context.js";
import {
  PLUGIN_CAPABILITIES,
  normalizePluginCapabilities,
  restrictBundleContext,
  unknownPluginCapabilities,
} from "../../../../src/backend/plugins/capabilities.js";
import { PluginLoaderService } from "../../../../src/backend/plugins/PluginLoaderService.js";
import { HarnessError, PluginLoadError } from "../../../../src/shared/errors.js";
import {
  captureRejection,
  captureThrow,
  stubHostServices,
} from "./support.js";

function fakeHub() {
  return {
    registerSurface: vi.fn(() => () => undefined),
    unregisterSurface: vi.fn(() => true),
    hasSurface: vi.fn(() => true),
    listSurfaces: vi.fn(() => ["usage"]),
    secretMethod: vi.fn(() => "should not be reachable"),
  };
}

function pluginContextBase() {
  return {
    plugin: {
      name: "@decaf-ts/harness-control",
      version: "1.0.0",
      directory: ".",
    },
    bus: {
      register: () => () => undefined,
      dispatch: async () => ({}),
      observable: () => ({
        subscribe: () => ({ unsubscribe: () => undefined }),
      }),
    },
    registry: {
      getSeam: () => undefined,
      defineSeam: () => {
        throw new HarnessError("no seam", "TestSeamUnavailable", 503);
      },
    },
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
    effect: () => undefined,
    config: {},
  } as any;
}

describe("platform control capability and context seam", () => {
  it("lists control in PLUGIN_CAPABILITIES with singular and legacy aliases", () => {
    expect(PLUGIN_CAPABILITIES).toContain("control");
    expect([...normalizePluginCapabilities(["control"])]).toEqual(["control"]);
    expect([...normalizePluginCapabilities(["controls"])]).toEqual(["control"]);
    expect([...normalizePluginCapabilities(["control-surface"])]).toEqual([
      "control",
    ]);
    expect([...normalizePluginCapabilities(["bogus", "control"])]).toEqual([
      "control",
    ]);
    expect(unknownPluginCapabilities(["control", "bogus"])).toEqual(["bogus"]);
    expect(unknownPluginCapabilities(["panels", "weird", 7])).toEqual([
      "weird",
      "7",
    ]);
  });

  it("gates ctx.control behind the control capability and exposes only seam methods", async () => {
    const hub = fakeHub();
    const host = stubHostServices({ "harness-control": hub });
    try {
      const context = createPluginContext(
        pluginContextBase(),
        new ContributionRegistry(),
        "control-probe"
      );

      const denied = restrictBundleContext(context, new Set());
      const deniedError = captureThrow(() =>
        (denied as any).control.registerSurface({ id: "x" })
      );
      expect(deniedError).toBeInstanceOf(HarnessError);
      expect(deniedError.code).toBe(403);
      expect(deniedError.message).toMatch(
        /"control" requires one of the declared capabilities: control/
      );
      expect(hub.registerSurface).not.toHaveBeenCalled();

      const descriptor = Object.getOwnPropertyDescriptor(
        denied,
        "control"
      );
      expect(descriptor?.value).toBeDefined();
      const descriptorError = captureThrow(() =>
        descriptor!.value.registerSurface({ id: "x" })
      );
      expect(descriptorError.code).toBe(403);
      expect(hub.registerSurface).not.toHaveBeenCalled();

      const granted = restrictBundleContext(
        context,
        normalizePluginCapabilities(["control-surface"])
      );
      expect(Object.is(granted.control, hub)).toBe(false);
      const dispose = granted.control!.registerSurface!({ id: "usage" });
      expect(hub.registerSurface).toHaveBeenCalledWith({ id: "usage" });
      expect(typeof dispose).toBe("function");
      expect(granted.control!.hasSurface!("usage")).toBe(true);
      expect(granted.control!.listSurfaces!()).toEqual(["usage"]);
      expect(granted.control!.unregisterSurface!("usage")).toBe(true);
      expect(hub.hasSurface).toHaveBeenCalledWith("usage");
      expect(hub.unregisterSurface).toHaveBeenCalledWith("usage");
      expect(hub.listSurfaces).toHaveBeenCalled();

      const secret = captureThrow(() =>
        (granted as any).control.secretMethod()
      );
      expect(secret).toBeInstanceOf(HarnessError);
      expect(secret.code).toBe(403);
      expect(secret.message).toContain(
        'Control surface "secretMethod" is not exposed'
      );
      expect(hub.secretMethod).not.toHaveBeenCalled();
      expect((granted as any).control.then).toBeUndefined();
    } finally {
      host.restore();
    }
  });

  it("reports a 503 ControlCapabilityError when no control hub service is available", () => {
    const host = stubHostServices({ "harness-control": undefined });
    try {
      const context = createPluginContext(
        pluginContextBase(),
        new ContributionRegistry(),
        "control-probe"
      );
      const granted = restrictBundleContext(
        context,
        new Set(["control"])
      );
      const error = captureThrow(() => granted.control!.hasSurface!("usage"));
      expect(error).toBeInstanceOf(HarnessError);
      expect(error.code).toBe(503);
      expect(error.message).toContain("Control surface is not available");
    } finally {
      host.restore();
    }
  });

  it("rejects a v2 manifest declaring an unknown capability", async () => {
    const root = await mkdtempPluginRoot();
    const directory = join(root, "bad-capability");
    try {
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, "package.json"),
        JSON.stringify({
          name: "bad-capability",
          version: "1.0.0",
          private: true,
          type: "module",
          decaf: {
            plugin: {
              apiVersion: 2,
              id: "bad-capability",
              capabilities: ["bogus"],
              entry: "./entry.mjs",
            },
          },
        }),
        "utf8"
      );
      await writeFile(
        join(directory, "entry.mjs"),
        "export const bundles = [{ name: 'noop', register() {} }];\n",
        "utf8"
      );
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: [],
        } as any,
        (plugin) => pluginContextBaseWith(plugin)
      );
      const statuses = await loader.status();
      const entry = statuses.find((item) => item.name === "bad-capability");
      expect(entry).toBeDefined();
      expect(entry?.error).toMatch(/unknown v2 capability/i);
      const failure = await captureRejection(() =>
        loader.activate("bad-capability")
      );
      expect(failure).toBeInstanceOf(PluginLoadError);
      expect(failure.message).toMatch(/unknown v2 capability/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("loads the control package manifest as v2 with id control, version 1.0.1-1 and no opensky dependency", async () => {
    const pluginRoot = resolve(__dirname, "../..");
    const manifest = JSON.parse(
      readFileSync(join(pluginRoot, "package.json"), "utf8")
    ) as Record<string, any>;
    const pluginManifest = manifest.decaf?.plugin;
    expect(manifest.name).toBe("@decaf-ts/harness-control");
    expect(manifest.version).toBe("1.0.1-1");
    expect(semver.satisfies(manifest.version, "^1.0.1-0")).toBe(true);
    expect(pluginManifest).toMatchObject({
      apiVersion: 2,
      id: "control",
      entry: "./dist/index.js",
    });
    expect([...pluginManifest.capabilities].sort()).toEqual([
      "commands",
      "controllers",
      "events",
      "services",
      "tools",
    ]);
    expect(
      Object.keys(pluginManifest.dependsOn ?? {}).join(" ").toLowerCase()
    ).not.toContain("opensky");
    for (const group of [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      expect(
        Object.keys(manifest[group] ?? {})
          .join(" ")
          .toLowerCase()
      ).not.toContain("opensky");
    }

    const root = await mkdtempPluginRoot();
    try {
      await symlink(pluginRoot, join(root, "control"), "dir");
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: [],
        } as any,
        (plugin) => pluginContextBaseWith(plugin)
      );
      const statuses = await loader.status();
      const entry = statuses.find(
        (item) => item.name === "@decaf-ts/harness-control"
      );
      expect(entry).toBeDefined();
      expect(entry?.version).toBe("1.0.1-1");
      expect(entry?.id).toBe("control");
      expect(entry?.capabilities).toEqual([
        "services",
        "controllers",
        "tools",
        "commands",
        "events",
      ]);
      expect(entry?.error).toBeUndefined();
      const loaded = loader.manifestFor("@decaf-ts/harness-control");
      expect(loaded).toMatchObject({
        apiVersion: 2,
        id: "control",
        entry: "./dist/index.js",
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("registers providers, controller, tools and commands from the control bundle and unwinds them", async () => {
    const control = new ControlService();
    const host = stubHostServices({ "harness-control": control });
    const effects: Array<() => unknown> = [];
    const controllerDispose = vi.fn();
    const toolDispose = vi.fn();
    const contributionDispose = vi.fn();
    const commandDispose = vi.fn();
    const registerController = vi.fn(() => controllerDispose);
    const toolNames: string[] = [];
    const toolRegister = vi.fn((tool: any) => {
      toolNames.push(tool.name);
      return toolDispose;
    });
    const contributionRegister = vi.fn(() => contributionDispose);
    const commandRegister = vi.fn(() => commandDispose);
    try {
      await controlBundle.register({
        pluginId: "control",
        context: undefined,
        bus: { dispatch: async () => ({}) },
        harnessHome: undefined,
        config: {},
        effect: (disposer: () => unknown) => {
          effects.push(disposer);
        },
        registerController,
        tools: { register: toolRegister },
        contributions: { register: contributionRegister },
        commands: { register: commandRegister },
      } as any);

      expect(registerController).toHaveBeenCalledWith(ControlController);
      expect(toolNames.sort()).toEqual([
        "control_batch",
        "control_describe",
        "control_execute",
        "control_query",
        "control_subscribe",
        "control_wait",
      ]);
      expect(contributionRegister).toHaveBeenCalled();
      expect(commandRegister).toHaveBeenCalled();
      expect(control.listSurfaces()).toEqual(
        expect.arrayContaining([
          "system",
          "usage",
          "inbox",
          "session",
          "workspace",
          "settings",
          "storyboard",
          "workflow",
          "creator",
        ])
      );
      expect(control.isActive).toBe(true);

      for (const dispose of effects.reverse()) dispose();
      expect(control.isActive).toBe(false);
      expect(toolDispose).toHaveBeenCalled();
      expect(controllerDispose).toHaveBeenCalled();
      expect(contributionDispose).toHaveBeenCalled();
      expect(commandDispose).toHaveBeenCalled();
    } finally {
      host.restore();
    }
  });
});

async function mkdtempPluginRoot(): Promise<string> {
  return mkdtemp(join(process.cwd(), "node_modules", ".control-manifest-"));
}

function pluginContextBaseWith(plugin: any): any {
  const base = pluginContextBase();
  return { ...base, plugin };
}
