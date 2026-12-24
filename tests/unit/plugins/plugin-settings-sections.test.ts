/**
 * Settings sections of the catalogue: a plugin that declares one in its manifest is listed on and
 * off, and listing it off never loads its code.
 */
import "reflect-metadata";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { PluginsController } from "../../../src/backend/server/controllers/plugins.controller";
import { terminalBundle } from "../../../plugins/terminal/src/backend/bundle";
import { TerminalSettingsController } from "../../../plugins/terminal/src/backend/http/TerminalSettingsController";
import { removeDir, tempDir } from "../core/tools/support";
import { resetPluginLoader } from "./wp2-support";
import { describe, it, expect, afterEach, vi } from "vitest";

const NAME = "settings-fixture";
const DECLARED = { id: "fixture.settings", title: "Fixture", description: "From the manifest", order: 7 };

describe("settings sections of the catalogue", () => {
  let base: string;
  let loader: PluginLoaderService;
  let contributions: ContributionRegistry;

  async function boot(settings: unknown, enabled: string[]): Promise<void> {
    base = await tempDir("harness-settings-sections-");
    const directory = join(base, NAME);
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify({
        name: NAME,
        version: "1.0.0",
        type: "module",
        decaf: {
          plugin: { apiVersion: 2, id: "fixture", capabilities: ["panels"], bundles: ["./bundle.mjs"], settings },
        },
      })
    );
    await writeFile(
      join(directory, "bundle.mjs"),
      `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(join(base, "loaded"))}, "");
export const bundles = [{ name: "fixture", register(ctx) {
  ctx.effect(ctx.registerPanel({ kind: "panel", id: "fixture.settings", slot: "sidebar", title: "From the panel", order: 3 }));
} }];`
    );
    contributions = new ContributionRegistry();
    loader = new PluginLoaderService();
    resetPluginLoader(loader);
    loader.initialize(
      { roots: [base], loadingMode: "npm", installRoot: base, enabled, contributions },
      (plugin) => ({ plugin, bus: new EventBus(), skills: {}, tools: {}, effect: () => undefined }) as unknown as BundleContext
    );
    const statuses = await loader.activateAll();
    expect(statuses.map(({ error }) => error)).toEqual([undefined]);
  }

  /** Body of `GET /plugins/ui-contributions`. */
  function catalogue(): Record<string, any> {
    let body: Record<string, any> = {};
    const response = {
      setHeader: () => undefined,
      status: () => response,
      json: (value: Record<string, any>) => (body = value),
    };
    new PluginsController(undefined as never, loader, contributions).uiContributions(undefined, response);
    return body;
  }

  afterEach(() => removeDir(base));

  it("lists a plugin that is off from its manifest, without loading its code", async () => {
    await boot(DECLARED, []);
    expect(catalogue()["settings"]).toEqual([{ ...DECLARED, pluginId: "fixture", enabled: false }]);
    // The other readers of the catalogue see what they saw before.
    expect(catalogue()["panels"]).toEqual([]);
    expect(existsSync(join(base, "loaded"))).toBe(false);
  });

  it("takes the texts of the registered panel while the plugin is on, and keeps the section after it is off", async () => {
    await boot(DECLARED, [NAME]);
    expect(catalogue()["panels"]).toHaveLength(1);
    expect(catalogue()["settings"]).toEqual([
      { id: "fixture.settings", title: "From the panel", order: 3, pluginId: "fixture", enabled: true },
    ]);
    await loader.disable(NAME);
    expect(catalogue()["panels"]).toEqual([]);
    expect(catalogue()["settings"]).toEqual([{ ...DECLARED, pluginId: "fixture", enabled: false }]);
  });

  it("does not list a plugin that declares no section, or a malformed one", async () => {
    await boot(undefined, [NAME]);
    expect(catalogue()["panels"]).toHaveLength(1);
    expect(catalogue()["settings"]).toEqual([]);
    await removeDir(base);
    await boot({ id: "fixture.settings", title: "  " }, []);
    expect(catalogue()["settings"]).toEqual([]);
  });

  it("the terminal settings routes stay mounted after the plugin is off", () => {
    const registerController = vi.fn(() => () => undefined);
    void terminalBundle.registerAlways?.({ registerController, effect: () => undefined } as never);
    expect(registerController).toHaveBeenCalledWith(TerminalSettingsController, { always: true });
  });
});
