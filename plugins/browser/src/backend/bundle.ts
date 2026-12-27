/**
 * @module harness-browser/backend/bundle
 * @description Registration of the browser plugin in the harness.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { BROWSER_PLUGIN_ID } from "../shared/constants.js";
import { BrowserSettings } from "../shared/models/BrowserSettings.js";
import type { IBrowserSettings } from "../shared/settings.js";
import { ChromeProbe, type IChromeProbe } from "./browser/chrome-probe.js";
import type { IBrowserDriver } from "./browser/driver.js";
import { BrowserManager, type IBrowserLaunchConfig } from "./browser/manager.js";
import { PlaywrightDriver } from "./browser/playwright-driver.js";
import { type IBrowserConfig, resolveBrowserConfig } from "./config.js";
import { BrowserController } from "./http/BrowserController.js";
import { BrowserInstallSource, BrowserViewSource } from "./updates/BrowserSources.js";
import { BrowserSettingsController } from "./http/BrowserSettingsController.js";
import { PlaywrightInstaller, resolvePlaywrightCli } from "./install/playwright-installer.js";
import { PkexecRunner } from "./install/privilege-runner.js";
import { BrowserTabRecord } from "./models/BrowserTabRecord.js";
import { BrowserInstallService } from "./services/BrowserInstallService.js";
import { BrowserRecallService, type IBrowserSessionHistory } from "./services/BrowserRecallService.js";
import { BrowserRuntimeService } from "./services/BrowserRuntimeService.js";
import { BrowserSettingsService, type IBrowserSettingsStore } from "./services/BrowserSettingsService.js";
import { BrowserTabService } from "./services/BrowserTabService.js";
import { BrowserViewRegistryService } from "./services/BrowserViewRegistryService.js";
import { ChromeResolverService } from "./services/ChromeResolverService.js";
import { BrowserToolSessions } from "./tools/browser-tool.js";
import { type IBrowserToolRegistries, registerBrowserTools } from "./tools/register.js";

/** Channel the harness announces an archived session on. */
export const SESSION_ARCHIVED_CHANNEL = "workspace/session-archived";
/** Channel the harness announces a session deleted for good on. */
export const SESSION_DELETED_CHANNEL = "workspace/session-deleted";

/** Part of the harness bundle context the browser plugin uses. */
export interface IBrowserBundleContext extends Omit<IBrowserToolRegistries, "bus"> {
  readonly bus: { register(event: string, mode: any, handler: any, ...args: any[]): () => void };
  readonly sessions: IBrowserSessionHistory;
  /** The installed plugin package. */
  readonly plugin: { readonly directory: string };
  /** The TCP port of this harness server, after listen. */
  readonly serverPort?: () => number | undefined;
  /** The harness home resolved at start by the server's home owner. */
  readonly harnessHome?: string;
  /** Host command environment builder (capability services). */
  readonly commandEnvironment?: {
    readonly childEnvironment: (
      overrides?: Record<string, string | undefined>,
      options?: Record<string, unknown>
    ) => Record<string, string | undefined>;
  };
  registerModel(model: unknown, options?: { always?: boolean }): () => void;
  registerController?(controller: unknown, options?: { always?: boolean }): () => void;
  effect(disposer: () => void | Promise<void>, options?: { label?: string; group?: string }): void;
}

/** Bundle contract the harness loader registers. */
export interface IBrowserBundle {
  readonly name: string;
  registerAlways(ctx: IBrowserBundleContext): void;
  register(ctx: IBrowserBundleContext): Promise<void>;
}

/** Collaborators a test replaces; an activation by the loader uses the host's. */
export interface IBrowserActivationOptions {
  readonly config?: IBrowserConfig;
  readonly settingsStore?: IBrowserSettingsStore;
  readonly driver?: IBrowserDriver;
  readonly probe?: IChromeProbe;
}

const log = Logging.for("HarnessBrowserPlugin");

/** Launch settings of an agent browser, from the settings as they are now. */
function agentLaunchConfig(settings: IBrowserSettings, chrome: ChromeResolverService): IBrowserLaunchConfig {
  return {
    executablePath: async () => (await chrome.require()).path,
    onLaunchFailed: () => chrome.invalidate(),
    headless: settings.headless,
    noSandbox: settings.noSandbox,
    viewport: { width: settings.viewportWidth, height: settings.viewportHeight },
    maxContextDeltas: settings.maxContextDeltas,
  };
}

/** Launch settings of the browser the views share when they do not show the agent's. */
function viewLaunchConfig(settings: IBrowserSettings, chrome: ChromeResolverService): IBrowserLaunchConfig {
  return {
    ...agentLaunchConfig(settings, chrome),
    headless: true,
    denyDownloads: true,
    blockPopups: true,
    viewport: { width: 1280, height: 800 },
  };
}

// The class of a service must be loaded for its key to resolve.
void [
  BrowserSettingsService,
  ChromeResolverService,
  BrowserInstallService,
  BrowserRuntimeService,
  BrowserTabService,
  BrowserRecallService,
  BrowserViewRegistryService,
];

/**
 * @description Start the browser plugin.
 * @summary Configures the services, adds the routes, and adds the tools with their prompt section.
 * A stored `enabled: false` is turned back on. Everything it adds is removed through `ctx.effect`.
 * @param {IBrowserBundleContext} ctx - harness bundle context.
 * @param {IBrowserActivationOptions} [options] - collaborators replaced by tests.
 * @function activateBrowser
 */
export async function activateBrowser(
  ctx: IBrowserBundleContext,
  options: IBrowserActivationOptions = {}
): Promise<void> {
  const config =
    options.config ??
    resolveBrowserConfig(
      ctx.harnessHome
        ? { ...process.env, HARNESS__HOME: ctx.harnessHome }
        : process.env
    );
  const settings = Service.get<BrowserSettingsService>("harness-browser-settings");
  const chrome = Service.get<ChromeResolverService>("harness-browser-chrome");
  const runtime = Service.get<BrowserRuntimeService>("harness-browser-runtime");
  const recall = Service.get<BrowserRecallService>("harness-browser-recall");
  const views = Service.get<BrowserViewRegistryService>("harness-browser-views");
  const install = Service.get<BrowserInstallService>("harness-browser-install");
  const driver =
    options.driver ??
    new PlaywrightDriver(
      ctx.commandEnvironment
        ? () => ctx.commandEnvironment!.childEnvironment() as NodeJS.ProcessEnv
        : undefined
    );
  const probe = options.probe ?? new ChromeProbe(driver);

  settings.configure({ dataDir: config.dataDir, ...(options.settingsStore ? { store: options.settingsStore } : {}) });
  chrome.configure({ config, settings: () => settings.get(), probe });
  ctx.effect(() => chrome.dispose(), { label: "browser discovery" });
  const cli = resolvePlaywrightCli(ctx.plugin.directory);
  install.configure({
    config,
    chrome,
    probe,
    cli,
    installer: new PlaywrightInstaller(cli),
    privilege: new PkexecRunner(),
  });
  ctx.effect(() => install.dispose(), { label: "browser install" });
  runtime.configure({
    launchConfig: () => agentLaunchConfig(settings.snapshot(), chrome),
    driver,
    store: Service.get<BrowserTabService>("harness-browser-tabs"),
    maxTabs: config.maxViews,
    viewed: (sessionId) => views.isViewing(sessionId),
    others: () => views.limitCandidates(),
  });
  recall.configure(ctx.sessions);
  ctx.effect(() => runtime.dispose(), { label: "agent browsers" });
  views.configure({
    runtime,
    requireChrome: () => chrome.require(),
    createManager: () => new BrowserManager(viewLaunchConfig(settings.snapshot(), chrome), driver),
    enabled: () => settings.snapshot().enabled,
    headless: () => settings.snapshot().headless,
    allowedLoopback: config.allowedLoopback,
    harnessPort: () => ctx.serverPort?.(),
    graceMs: config.graceMs,
    log: (message) => log.warn(message),
  });
  ctx.effect(() => views.dispose(), { label: "browser views" });

  const calls = new BrowserToolSessions();
  let removeTools: (() => void) | undefined;
  const addTools = (): void => {
    removeTools ??= registerBrowserTools(
      ctx,
      {
        runtime,
        settings: () => settings.get(),
        snapshot: () => settings.snapshot(),
        dataDir: config.dataDir,
        recall: (sessionId, input) => recall.recall(sessionId, input),
      },
      calls
    );
  };
  ctx.effect(() => removeTools?.(), { label: "browser tools" });

  // The switch of the settings page is the plugin itself: a stored `enabled: false` never leaves an
  // active plugin without its tools.
  if (!(await settings.get(ctx.context)).enabled) await settings.update({ enabled: true }, ctx.context);
  addTools();
  ctx.effect(
    settings.onChange((next, previous) => {
      // Turned off, the tools stay and answer that the browser is disabled.
      if (next.enabled) addTools();
      if (next.chromePath !== previous.chromePath || next.noSandbox !== previous.noSandbox) chrome.invalidate();
      if (next.headless !== previous.headless) void runtime.restartAll();
    })
  );
  ctx.effect(
    ctx.bus.register(
      SESSION_ARCHIVED_CHANNEL,
      "parallel",
      ({ sessionId }: { sessionId: string }) => {
        calls.forget(sessionId);
        // Closing a browser takes seconds; archiving the session does not wait for it.
        void runtime.cleanupSession(sessionId);
      },
      ctx.context,
      { description: "Closes the browser of an archived session." }
    )
  );
  const tabs = Service.get<BrowserTabService>("harness-browser-tabs");
  ctx.effect(
    ctx.bus.register(
      SESSION_DELETED_CHANNEL,
      "parallel",
      async ({ sessionId }: { sessionId?: unknown }) => {
        if (typeof sessionId !== "string" || sessionId.length === 0) return;
        calls.forget(sessionId);
        void runtime.cleanupSession(sessionId);
        try {
          await tabs.removeSession(sessionId, ctx.context);
        } catch (error: unknown) {
          Logging.for("HarnessBrowserPlugin").warn(
            "browser: could not remove the tabs of a deleted conversation",
            { sessionId, error: error instanceof Error ? error.message : String(error) }
          );
        }
      },
      ctx.context,
      { description: "Removes the stored tabs of a deleted conversation." }
    )
  );
  if (ctx.registerController) {
    ctx.effect(ctx.registerController(BrowserController));
    const updates = Service.get<
      Service & { register(source: BrowserViewSource | BrowserInstallSource): () => void }
    >("harness-update-sources");
    // Registered after the views on purpose: the sources leave first, so the page hears the view
    // is gone (changed) and closes with 1012 to connect again, as the terminal page does.
    ctx.effect(updates.register(new BrowserViewSource(views)));
    ctx.effect(updates.register(new BrowserInstallSource(install)));
  }
  log.info("Registered browser harness bundle");
}

/**
 * @description Browser harness bundle.
 * @summary The settings model and routes and the tab model stay registered while the plugin is
 * trusted, so the settings page still saves and the saved rows survive a disable. Everything else belongs to one activation.
 * @const browserBundle
 * @type {IBrowserBundle}
 * @category Plugins
 */
export const browserBundle: IBrowserBundle = {
  name: BROWSER_PLUGIN_ID,
  registerAlways(ctx) {
    ctx.effect(ctx.registerModel(BrowserSettings, { always: true }));
    if (ctx.registerController) ctx.effect(ctx.registerController(BrowserSettingsController, { always: true }));
  },
  async register(ctx) {
    ctx.effect(ctx.registerModel(BrowserSettings));
    ctx.effect(ctx.registerModel(BrowserTabRecord));
    await activateBrowser(ctx);
  },
};

/** Bundles exported to the harness loader. */
export const bundles = [browserBundle];
