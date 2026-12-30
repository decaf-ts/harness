import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import {
  ContributionRegistry,
  PLUGIN_CATALOG_CHANNEL,
} from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import {
  PluginDisabledByConfigError,
  PluginMissingDependencyError,
  PluginNotInstalledError,
} from "../../../src/shared/errors";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../core/tools/support";
import { describe, beforeEach, afterEach, expect, it } from "vitest";

interface Failure {
  code?: number;
  message?: string;
}

async function captureAsync(
  action: () => Promise<unknown>
): Promise<Failure | undefined> {
  try {
    await action();
  } catch (error) {
    return error as Failure;
  }
  return undefined;
}

async function writePlugin(
  directory: string,
  name: string,
  options: { throws?: boolean; inject?: string[]; dependsOn?: Record<string, string> } = {}
): Promise<string> {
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
            bundles: ["./bundle.mjs"],
            inject: options.inject,
            dependsOn: options.dependsOn,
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
    `export const bundles = [{
  name: "${name}-bundle",
  register(ctx) {
    ${
      options.throws
        ? 'throw new Error("fixture activation boom");'
        : "void ctx;"
    }
  },
}];
`,
    "utf8"
  );
  return directory;
}

const factory = (plugin: {
  name: string;
}): BundleContext =>
  ({
    plugin,
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
    effect: () => undefined,
  }) as unknown as BundleContext;

describe("harness plugin loader: allowlist snapshots and persisted enable/disable", () => {
  const reporter = installReporter("unit-plugin-toggle");
  let base: string;
  let installRoot: string;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-toggle-unit-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - isAllowlisted and configSnapshot report the effective allowlist and disabled wins",
    async () => {
      const report = newReport();
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          enabled: ["plugin-a", "plugin-b"],
          disabled: ["plugin-b"],
          registries: ["https://registry.example"],
        },
        factory
      );

      report.assertToBe(true, loader.isAllowlisted("plugin-a"), "plugin-a allowlisted");
      report.assertToBe(
        false,
        loader.isAllowlisted("plugin-b"),
        "disabled wins over enabled"
      );
      report.assertToBe(false, loader.isAllowlisted("plugin-c"), "plugin-c absent");
      report.assertToBe(false, loader.isAllowlisted("   "), "blank name");

      const snapshot = loader.configSnapshot();
      report.assertToContain(snapshot.enabled, "plugin-a", "snapshot enabled");
      report.assertToContain(
        snapshot.disabled,
        "plugin-b",
        "snapshot disabled"
      );
      report.assertToContain(snapshot.roots, installRoot, "snapshot roots");
      report.assertToContain(
        snapshot.registries,
        "https://registry.example",
        "snapshot registries"
      );

      await submitReport(reporter, report, { status: 200, data: { snapshot } });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - setEnabled updates the in-memory lists and persists each operator toggle",
    async () => {
      const report = newReport();
      const persisted: Array<{ name: string; enabled: boolean }> = [];
      await writePlugin(join(installRoot, "toggle-plugin"), "toggle-plugin");

      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          enabled: [],
          disabled: [],
          persistEnabled: async (name, enabled) => {
            persisted.push({ name, enabled });
          },
        },
        factory
      );

      await loader.status();
      const enabled = await loader.setEnabled("toggle-plugin", true);
      report.assertToBe(true, enabled.enabled, "plugin activated");
      report.assertToBe(true, loader.isAllowlisted("toggle-plugin"), "now allowlisted");
      report.assertToEqual(
        ["toggle-plugin"],
        loader.configSnapshot().enabled,
        "enabled list contains the plugin"
      );
      report.assertToBe(
        false,
        loader.configSnapshot().disabled.includes("toggle-plugin"),
        "disabled list does not contain the plugin"
      );

      const disabled = await loader.setEnabled("toggle-plugin", false);
      report.assertToBe(false, disabled.enabled, "plugin unwound");
      report.assertToBe(
        false,
        loader.isAllowlisted("toggle-plugin"),
        "no longer allowlisted"
      );
      report.assertToEqual(
        ["toggle-plugin"],
        loader.configSnapshot().disabled,
        "disabled list contains the plugin"
      );
      report.assertToBe(
        false,
        loader.configSnapshot().enabled.includes("toggle-plugin"),
        "enabled list no longer contains the plugin"
      );

      report.assertToEqual(
        [
          { name: "toggle-plugin", enabled: true },
          { name: "toggle-plugin", enabled: false },
        ],
        persisted,
        "each operator toggle persisted once"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { persisted },
      });
    }
  );

  void itReportsOnFailure(
    "each toggle announces the catalogue once the status is committed, also for a plugin with no contribution",
    async () => {
      const report = newReport();
      await writePlugin(join(installRoot, "quiet-plugin"), "quiet-plugin");
      const bus = new EventBus();
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          enabled: [],
          disabled: [],
          contributions: new ContributionRegistry(bus),
        },
        factory
      );
      const read = async () => (await loader.status()).find(({ name }) => name === "quiet-plugin")?.enabled;
      await read();

      const seen: Array<Promise<boolean | undefined>> = [];
      const subscription = bus.observable(PLUGIN_CATALOG_CHANNEL).subscribe(() => seen.push(read()));
      const announced = async (): Promise<boolean | undefined> => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        const last = await seen.at(-1);
        seen.length = 0;
        return last;
      };
      await loader.enable("quiet-plugin");
      report.assertToBe(true, await announced(), "who reads after the last change of the enable sees it on");
      await loader.disable("quiet-plugin");
      report.assertToBe(false, await announced(), "who reads after the last change of the disable sees it off");
      subscription.unsubscribe();
      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "a locked plugin stays on whatever the lists, the overlay, a toggle or a removal say",
    async () => {
      const report = newReport();
      const persisted: string[] = [];
      for (const name of ["locked-plugin", "free-plugin"]) {
        await writePlugin(join(installRoot, name), name);
      }
      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          locked: ["locked-plugin"],
          enabled: ["free-plugin"],
          disabled: ["locked-plugin"],
          patchDisabled: ["locked-plugin"],
          uninstalled: ["locked-plugin"],
          persistEnabled: async (name) => void persisted.push(name),
          persistUninstalled: async (name) => void persisted.push(name),
        },
        factory
      );
      const find = async (name: string) =>
        (await loader.status()).find((status) => status.name === name);

      await loader.activateAll();
      report.assertToBe(true, (await find("locked-plugin"))?.enabled, "on in spite of every list");
      report.assertToBe(true, (await find("locked-plugin"))?.locked, "the status says it is locked");
      report.assertToBe(undefined, (await find("free-plugin"))?.locked, "another plugin is not");

      const off = await captureAsync(() => loader.setEnabled("locked-plugin", false));
      report.assertToBe(409, off?.code, "a toggle is refused");
      const removed = await captureAsync(() => loader.remove("locked-plugin"));
      report.assertToBe(409, removed?.code, "a removal is refused");
      await loader.applyPatchOverlay({
        disable: ["locked-plugin", "free-plugin"],
        uninstalled: ["locked-plugin"],
      });
      report.assertToBe(true, (await find("locked-plugin"))?.enabled, "still on after the overlay");
      report.assertToBe(false, (await find("free-plugin"))?.enabled, "the overlay turns the other off");
      report.assertToEqual([], persisted, "nothing was persisted");
      await submitReport(reporter, report, { status: 200, data: { persisted } });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a throwing activation rolls the in-memory lists back and does not persist",
    async () => {
      const report = newReport();
      const persisted: Array<{ name: string; enabled: boolean }> = [];
      await writePlugin(join(installRoot, "boom-plugin"), "boom-plugin", {
        throws: true,
      });

      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          enabled: [],
          disabled: [],
          persistEnabled: async (name, enabled) => {
            persisted.push({ name, enabled });
          },
        },
        factory
      );

      await loader.status();
      const failure = await captureAsync(() =>
        loader.setEnabled("boom-plugin", true)
      );

      report.assertToBeDefined(failure, "activation throws");
      report.assertToContain(
        String(failure?.message ?? ""),
        "PluginLoadError",
        "activation error name"
      );
      report.assertToContain(
        String(failure?.message ?? ""),
        "fixture activation boom",
        "activation reached the fixture bundle"
      );
      report.assertToEqual(
        [],
        loader.configSnapshot().enabled,
        "enabled list rolled back"
      );
      report.assertToEqual(
        [],
        loader.configSnapshot().disabled,
        "disabled list rolled back"
      );
      report.assertToBe(
        false,
        loader.isAllowlisted("boom-plugin"),
        "failed plugin is not allowlisted"
      );
      report.assertToEqual([], persisted, "no persisted toggle on failure");

      await submitReport(reporter, report, {
        status: 200,
        data: { failure, persisted },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - internal disable/remove paths never persist an operator toggle",
    async () => {
      const report = newReport();
      const persisted: Array<{ name: string; enabled: boolean }> = [];
      await writePlugin(join(installRoot, "lifecycle-plugin"), "lifecycle-plugin");

      const loader = new PluginLoaderService();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          enabled: ["lifecycle-plugin"],
          disabled: [],
          persistEnabled: async (name, enabled) => {
            persisted.push({ name, enabled });
          },
        },
        factory
      );

      await loader.activateAll();
      report.assertToBe(
        true,
        loader.isAllowlisted("lifecycle-plugin"),
        "boot allowlist activates the plugin"
      );
      report.assertToEqual([], persisted, "boot activation does not persist");

      const disabled = await loader.disable("lifecycle-plugin");
      report.assertToBe(false, disabled.enabled, "internal disable unwinds");
      report.assertToEqual(
        [],
        persisted,
        "internal disable does not persist"
      );

      await loader.setEnabled("lifecycle-plugin", true);
      report.assertToEqual(
        [{ name: "lifecycle-plugin", enabled: true }],
        persisted,
        "explicit setEnabled persists exactly once"
      );

      const removed = await loader.remove("lifecycle-plugin");
      report.assertToBe(false, removed.enabled, "remove disables first");
      report.assertToEqual(
        [{ name: "lifecycle-plugin", enabled: true }],
        persisted,
        "remove's internal disable does not persist"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { persisted },
      });
    }
  );

  it.each([
    ["the configuration of the server", { disabled: ["held-plugin"] }, {}, "turned off by the configuration of the server", PluginDisabledByConfigError],
    ["a missing service", {}, { inject: ["not-there"] }, "waits for: not-there", PluginMissingDependencyError],
    ["an unmet plugin dependency", {}, { dependsOn: { "missing-plugin": "^1.0.0" } }, "waits for: missing-plugin", PluginMissingDependencyError],
  ])("setEnabled refuses with the reason when %s keeps the plugin off, and keeps nothing", async (_why, config, options, reason, Failure) => {
    const persisted: string[] = [];
    await writePlugin(join(installRoot, "held-plugin"), "held-plugin", options);
    const loader = new PluginLoaderService();
    loader.initialize(
      {
        roots: [installRoot],
        installRoot,
        enabled: [],
        disabled: [],
        ...config,
        persistEnabled: async (name) => {
          persisted.push(name);
        },
      },
      factory
    );
    const before = (await loader.status()).find((status) => status.name === "held-plugin");

    const failure = (await loader.setEnabled("held-plugin", true).catch((error: unknown) => error)) as Error & Failure;

    expect(failure).toBeInstanceOf(Failure);
    expect(failure.code).toBe(409);
    expect(failure.message).toContain(reason);

    const after = (await loader.status()).find((status) => status.name === "held-plugin");
    expect([after?.enabled, after?.state]).toEqual([false, before?.state]);
    expect([after?.error, after?.missingDependencies, after?.missingServices]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(loader.isAllowlisted("held-plugin")).toBe(false);
    expect(persisted).toEqual([]);
  });

  it("refuses an uninstalled plugin as not installed, not as not trusted", async () => {
    await writePlugin(join(installRoot, "gone-plugin"), "gone-plugin");
    const loader = new PluginLoaderService();
    const config = {
      roots: [installRoot],
      installRoot,
      enabled: [],
      disabled: [],
    };
    loader.initialize(config, factory);
    await loader.status();
    loader.initialize({ ...config, uninstalled: ["gone-plugin"] }, factory);

    const failure = (await loader.setEnabled("gone-plugin", true).catch((error: unknown) => error)) as Error & {
      code?: number;
    };

    expect(failure).toBeInstanceOf(PluginNotInstalledError);
    expect(failure.code).toBe(409);
    expect(failure.message).toContain("it is not installed");
    expect(failure.message).not.toContain("does not trust");
  });
});
