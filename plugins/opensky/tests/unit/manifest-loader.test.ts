import "reflect-metadata";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import semver from "semver";
import openSkyDefault, {
  bundles as openSkyBundles,
  openSkyBundle,
} from "../../src/index.js";
import { PluginLoaderService } from "../../../../src/backend/plugins/PluginLoaderService.js";
import { HarnessError, PluginLoadError } from "../../../../src/shared/errors.js";
import {
  captureRejection,
  createBareControl,
  createFakeControl,
  stubHostServices,
} from "./support.js";

const openskyRoot = resolve(__dirname, "../..");
const controlRoot = resolve(__dirname, "../../../control");

function readJson(path: string): Record<string, any> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, any>;
}

function pluginContextBase(): Record<string, any> {
  return {
    plugin: {
      name: "@decaf-ts/harness-opensky",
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
  };
}

function contextFactory(plugin: any): any {
  return { ...pluginContextBase(), plugin };
}

async function createPluginRoot(names: string[]): Promise<string> {
  const root = await mkdtemp(
    join(process.cwd(), "node_modules", ".opensky-loader-")
  );
  for (const name of names) {
    await symlink(
      name === "opensky" ? openskyRoot : controlRoot,
      join(root, name),
      "dir"
    );
  }
  return root;
}

async function cleanupLoader(loader: PluginLoaderService): Promise<void> {
  try {
    const statuses = await loader.status();
    for (const status of [...statuses].reverse()) {
      if (status.enabled) {
        await loader.disable(status.name).catch(() => undefined);
      }
    }
  } catch {
    // best-effort test cleanup
  }
}

async function writeFixturePlugin(
  root: string,
  name: string,
  options: { dependsOn?: Record<string, string> } = {}
): Promise<void> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: [],
            entry: "./entry.mjs",
            ...(options.dependsOn ? { dependsOn: options.dependsOn } : {}),
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "entry.mjs"),
    `export const bundles = [{ name: ${JSON.stringify(name)}, register() {} }];\n`,
    "utf8"
  );
}

function statusOf(statuses: any[], name: string): any {
  return statuses.find((entry) => entry.name === name);
}

describe("OpenSky harness plugin manifest", () => {
  it("declares manifest v2 id opensky depending on control ^1.0.1-0", () => {
    const manifest = readJson(join(openskyRoot, "package.json"));
    expect(manifest.name).toBe("@decaf-ts/harness-opensky");
    expect(manifest.version).toBe("1.0.1-1");
    expect(semver.satisfies(manifest.version, "^1.0.1-0")).toBe(true);
    expect(manifest.decaf?.plugin).toMatchObject({
      apiVersion: 2,
      id: "opensky",
      capabilities: ["control"],
      dependsOn: { control: "^1.0.1-0" },
      entry: "./dist/index.js",
    });
    expect(manifest.decaf?.plugin?.capabilities).toEqual(["control"]);
    expect(openSkyDefault).toBe(openSkyBundle);
    expect(openSkyBundles).toEqual([openSkyBundle]);
  });

  it("keeps the control plugin free of any opensky dependency", () => {
    const control = readJson(join(controlRoot, "package.json"));
    expect(control.decaf?.plugin?.id).toBe("control");
    expect(
      Object.keys(control.decaf?.plugin?.dependsOn ?? {})
        .join(" ")
        .toLowerCase()
    ).not.toContain("opensky");
    for (const group of [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ]) {
      const names = Object.keys(control[group] ?? {})
        .join(" ")
        .toLowerCase();
      expect(names, `${group} names no opensky`).not.toContain("opensky");
      expect(names, `${group} names no private-sky`).not.toContain("private-sky");
    }
  });
});

describe("OpenSky bundle registration seam", () => {
  it("registers only the desktop surface and no tools, controllers, commands, routes or policy", async () => {
    const control = createFakeControl();
    const effects: Array<() => unknown> = [];
    const spies = {
      registerController: vi.fn(),
      registerRoute: vi.fn(),
      registerModel: vi.fn(),
      registerCommand: vi.fn(),
      registerContribution: vi.fn(),
      toolRegister: vi.fn(),
      promptSection: vi.fn(),
      promptContext: vi.fn(),
      promptVariable: vi.fn(),
      skillProvider: vi.fn(),
      policyReplace: vi.fn(),
      busRegister: vi.fn(),
    };
    await openSkyBundle.register({
      pluginId: "opensky",
      plugin: { name: "@decaf-ts/harness-opensky", version: "1.0.0" },
      bus: {
        register: spies.busRegister,
        dispatch: vi.fn(),
        observable: vi.fn(),
      },
      registry: { register: vi.fn() },
      tools: { register: spies.toolRegister },
      prompts: {
        section: spies.promptSection,
        addContext: spies.promptContext,
        variable: spies.promptVariable,
      },
      skills: { registerProvider: spies.skillProvider },
      contributions: { register: spies.registerContribution },
      commands: { register: spies.registerCommand },
      registerController: spies.registerController,
      registerRoute: spies.registerRoute,
      registerModel: spies.registerModel,
      policy: { replace: spies.policyReplace },
      control,
      config: {},
      effect: (disposer: () => unknown) => {
        effects.push(disposer);
      },
    } as any);

    expect(control.registerSurface).toHaveBeenCalledTimes(1);
    expect(control.listSurfaces()).toEqual(["desktop"]);
    expect(control.surfaces.get("desktop")?.descriptor).toMatchObject({
      id: "desktop",
      provider: "opensky",
      tier: "os",
      localDeploymentOnly: true,
      requiresDesktopSession: true,
    });
    for (const [label, spy] of Object.entries(spies)) {
      expect(spy, `${label} not called`).not.toHaveBeenCalled();
    }
    expect(effects.length).toBeGreaterThanOrEqual(1);
    for (const dispose of [...effects].reverse()) dispose();
    expect(control.listSurfaces()).toEqual([]);
  });

  it("fails closed with CAPABILITY_UNAVAILABLE when the control seam is absent", async () => {
    const missing = await captureRejection(() =>
      openSkyBundle.register({
        pluginId: "opensky",
        config: {},
        registry: { register: vi.fn(() => () => undefined) },
        effect: vi.fn(),
      } as any)
    );
    expect(missing.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    expect(missing.details).toMatchObject({
      plugin: "opensky",
      required: "control",
    });

    const incomplete = await captureRejection(() =>
      openSkyBundle.register({
        pluginId: "opensky",
        config: {},
        control: {},
        registry: { register: vi.fn(() => () => undefined) },
        effect: vi.fn(),
      } as any)
    );
    expect(incomplete.controlCode).toBe("CAPABILITY_UNAVAILABLE");
  });

  it("rejects unsafe elevation or approval-disable config before registering", async () => {
    const control = createFakeControl();
    const failure = await captureRejection(() =>
      openSkyBundle.register({
        pluginId: "opensky",
        config: { elevation: true },
        control,
        registry: { register: vi.fn(() => () => undefined) },
        effect: vi.fn(),
      } as any)
    );
    expect(failure.controlCode).toBe("POLICY_DENIED");
    expect(control.registerSurface).not.toHaveBeenCalled();
  });
});

describe("OpenSky plugin loader dependency behavior", () => {
  it("loads the opensky manifest as pending when control is not installed", async () => {
    const root = await createPluginRoot(["opensky"]);
    try {
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: ["@decaf-ts/harness-opensky"],
        } as any,
        (plugin) => contextFactory(plugin)
      );
      const statuses = await loader.activateAll();
      const opensky = statusOf(statuses, "@decaf-ts/harness-opensky");
      expect(opensky).toBeDefined();
      expect(opensky.version).toBe("1.0.1-1");
      expect(opensky.id).toBe("opensky");
      expect(opensky.capabilities).toEqual(["control"]);
      expect(opensky.enabled).toBe(false);
      expect(opensky.state).toBe("pending");
      expect(opensky.missingDependencies).toEqual(["control"]);
      expect(opensky.error).toBeUndefined();
      expect(loader.manifestFor("@decaf-ts/harness-opensky")).toMatchObject({
        apiVersion: 2,
        id: "opensky",
        entry: "./dist/index.js",
        dependsOn: { control: "^1.0.1-0" },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("stays pending with missingDependencies when control is explicitly disabled", async () => {
    const root = await createPluginRoot(["control", "opensky"]);
    try {
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: [
            "@decaf-ts/harness-control",
            "@decaf-ts/harness-opensky",
          ],
          disabled: ["@decaf-ts/harness-control"],
        } as any,
        (plugin) => contextFactory(plugin)
      );
      const statuses = await loader.activateAll();
      const control = statusOf(statuses, "@decaf-ts/harness-control");
      expect(control.enabled).toBe(false);
      const opensky = statusOf(statuses, "@decaf-ts/harness-opensky");
      expect(opensky.enabled).toBe(false);
      expect(opensky.state).toBe("pending");
      expect(opensky.missingDependencies).toEqual(["control"]);
      expect(opensky.error).toBeUndefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("stays pending while control is present but not enabled, then activates after control", async () => {
    const root = await createPluginRoot(["control", "opensky"]);
    const control = createBareControl();
    const host = stubHostServices({ "harness-control": control });
    const loader = new PluginLoaderService();
    try {
      loader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: ["@decaf-ts/harness-opensky"],
        } as any,
        (plugin) => contextFactory(plugin)
      );
      const statuses = await loader.activateAll();
      expect(statusOf(statuses, "@decaf-ts/harness-control").enabled).toBe(false);
      const pending = statusOf(statuses, "@decaf-ts/harness-opensky");
      expect(pending.enabled).toBe(false);
      expect(pending.state).toBe("pending");
      expect(pending.missingDependencies).toEqual(["control"]);
      expect(control.hasSurface("desktop")).toBe(false);

      const controlStatus = await loader.setEnabled(
        "@decaf-ts/harness-control",
        true
      );
      expect(controlStatus.enabled).toBe(true);
      expect(controlStatus.state).toBe("active");

      let opensky = statusOf(await loader.status(), "@decaf-ts/harness-opensky");
      if (!opensky?.enabled) {
        opensky = await loader.activate("@decaf-ts/harness-opensky");
      }
      expect(opensky.enabled).toBe(true);
      expect(opensky.state).toBe("active");
      expect(opensky.missingDependencies).toBeUndefined();
      expect(opensky.error).toBeUndefined();
      expect(control.hasSurface("desktop")).toBe(true);
      expect(control.listSurfaces()).toEqual(
        expect.arrayContaining(["desktop", "system", "usage"])
      );
    } finally {
      await cleanupLoader(loader);
      host.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("activates control before opensky and reports both active with desktop registered", async () => {
    const root = await createPluginRoot(["control", "opensky"]);
    const control = createBareControl();
    const host = stubHostServices({ "harness-control": control });
    const loader = new PluginLoaderService();
    try {
      loader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: [
            "@decaf-ts/harness-opensky",
            "@decaf-ts/harness-control",
          ],
        } as any,
        (plugin) => contextFactory(plugin)
      );
      const statuses = await loader.activateAll();
      const controlStatus = statusOf(statuses, "@decaf-ts/harness-control");
      const openskyStatus = statusOf(statuses, "@decaf-ts/harness-opensky");
      expect(controlStatus.enabled).toBe(true);
      expect(controlStatus.state).toBe("active");
      expect(openskyStatus.enabled).toBe(true);
      expect(openskyStatus.state).toBe("active");
      expect(openskyStatus.missingDependencies).toBeUndefined();
      expect(openskyStatus.error).toBeUndefined();
      expect(control.hasSurface("desktop")).toBe(true);
    } finally {
      await cleanupLoader(loader);
      host.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps cycle and missing-dependency reporting unchanged", async () => {
    const root = await createPluginRoot([]);
    try {
      await writeFixturePlugin(root, "cycle-a", {
        dependsOn: { "cycle-b": "^1" },
      });
      await writeFixturePlugin(root, "cycle-b", {
        dependsOn: { "cycle-a": "^1" },
      });
      await writeFixturePlugin(root, "missing-dependent", {
        dependsOn: { "missing-provider": "^1" },
      });

      const missingLoader = new PluginLoaderService();
      missingLoader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: ["missing-dependent"],
        } as any,
        (plugin) => contextFactory(plugin)
      );
      const missingStatuses = await missingLoader.activateAll();
      const pending = statusOf(missingStatuses, "missing-dependent");
      expect(pending.enabled).toBe(false);
      expect(pending.state).toBe("pending");
      expect(pending.missingDependencies).toEqual(["missing-provider"]);

      const cycleLoader = new PluginLoaderService();
      cycleLoader.initialize(
        {
          roots: [root],
          installRoot: root,
          enabled: ["cycle-a", "cycle-b", "missing-dependent"],
        } as any,
        (plugin) => contextFactory(plugin)
      );
      const failure = await captureRejection(() => cycleLoader.activateAll());
      expect(failure).toBeInstanceOf(PluginLoadError);
      expect(String(failure.message)).toMatch(/Plugin dependency cycle/);
      expect(String(failure.message)).toContain("cycle-a");
      expect(String(failure.message)).toContain("cycle-b");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
