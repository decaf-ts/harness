/**
 * @module harness-browser/backend/bundle
 * @description Registration of the browser plugin in the harness.
 */
import "reflect-metadata";
import { type Context, Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { BROWSER_PLUGIN_ID } from "../shared/constants.js";
import { BrowserSettings } from "../shared/models/BrowserSettings.js";
import { type IBrowserConfig, resolveBrowserConfig } from "./config.js";
import { BrowserController } from "./http/BrowserController.js";
import { BrowserSettingsService } from "./services/BrowserSettingsService.js";
import { ChromeResolverService } from "./services/ChromeResolverService.js";

/** Part of the harness bundle context the browser plugin uses. */
export interface IBrowserBundleContext {
  readonly context: Context<any>;
  registerModel(model: unknown, options?: { always?: boolean }): () => void;
  registerController?(controller: unknown): () => void;
  effect(disposer: () => void | Promise<void>, options?: { label?: string; group?: string }): void;
}

/** Bundle contract the harness loader registers. */
export interface IBrowserBundle {
  readonly name: string;
  registerAlways(ctx: IBrowserBundleContext): void;
  register(ctx: IBrowserBundleContext): Promise<void>;
}

const log = Logging.for("HarnessBrowserPlugin");

/** Gives the services the configuration of this activation. */
function configureServices(config: IBrowserConfig): { settings: BrowserSettingsService; chrome: ChromeResolverService } {
  const settings = Service.get<BrowserSettingsService>("harness-browser-settings");
  const chrome = Service.get<ChromeResolverService>("harness-browser-chrome");
  settings.configure({ dataDir: config.dataDir });
  chrome.configure({ config, settings: () => settings.get() });
  return { settings, chrome };
}

void BrowserSettingsService;
void ChromeResolverService;

/**
 * @description Browser harness bundle.
 * @summary The settings model stays registered while the plugin is trusted, so the saved row
 * survives a disable. Everything else belongs to one activation and is undone through
 * `ctx.effect`.
 * @const browserBundle
 * @type {IBrowserBundle}
 * @category Plugins
 */
export const browserBundle: IBrowserBundle = {
  name: BROWSER_PLUGIN_ID,
  registerAlways(ctx) {
    ctx.effect(ctx.registerModel(BrowserSettings, { always: true }));
  },
  async register(ctx) {
    ctx.effect(ctx.registerModel(BrowserSettings));
    const { settings, chrome } = configureServices(resolveBrowserConfig());
    const current = await settings.get(ctx.context);
    ctx.effect(
      settings.onChange((next, previous) => {
        if (next.chromePath !== previous.chromePath || next.noSandbox !== previous.noSandbox) chrome.invalidate();
      })
    );
    if (ctx.registerController) ctx.effect(ctx.registerController(BrowserController));
    log.info("Registered browser harness bundle", { enabled: current.enabled });
  },
};

/** Bundles exported to the harness loader. */
export const bundles = [browserBundle];
