import "reflect-metadata";
import { createRequire } from "node:module";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Model, ModelConstructor } from "@decaf-ts/decorator-validation";
import { ObjectLoader } from "@decaf-ts/integrations/loader";
import { Logging } from "@decaf-ts/logging";
import { withHarnessContext } from "../core/context.js";
import { asHarnessError, PluginLoadError } from "../core/errors.js";
import {
  isHarnessBundle,
  PLUGIN_TRUST_MODEL,
  type BundleContext,
  type HarnessBundle,
  type HarnessPluginPackageManifest,
  type InstalledPlugin,
  type PluginStatus,
  type ResolvedBundle,
} from "./types.js";

/**
 * @description Loader configuration
 * @summary `enabled` is the boot-activation allowlist and `disabled` is the
 * kill-switch; both compare against the installed package name.
 * @interface PluginLoaderConfig
 * @category Plugins
 */
export interface PluginLoaderConfig {
  /** Extra directories scanned for installed plugin packages. */
  roots?: string[];
  /** Individual plugin package directories scanned in addition to `roots`. */
  pluginDirs?: string[];
  /** Allowlist of package names that may activate during `activateAll()`. */
  enabled?: string[];
  /** Kill-switch of package names that never activate, even when allowlisted. */
  disabled?: string[];
  /** Adapter alias plugin models are registered against. */
  adapterAlias?: string;
}

/**
 * @description Creates the bundle context for one installed plugin
 * @typedef BundleContextFactory
 * @category Plugins
 */
export type BundleContextFactory = (
  plugin: InstalledPlugin
) => BundleContext;

interface LoadedPlugin {
  plugin: InstalledPlugin;
  bundles: ResolvedBundle[];
  disposers: Array<() => void>;
  enabled: boolean;
  error?: string;
}

const MANIFEST_FIELD = "decaf.harness.plugin";

/**
 * @description Discovers and mounts harness plugin packages
 * @summary A harness plugin is an npm package whose `package.json` declares
 * `decaf.harness.plugin.bundles`. The loader discovers installed packages on
 * disk, imports each bundle entrypoint through `ObjectLoader`, and registers
 * the bundles after the built-in profile bundles. Boot activation is
 * allowlist-only: only packages listed in `enabled` activate, and `disabled`
 * wins as the kill-switch; a discovered plugin that is not allowlisted stays
 * inactive until an explicit {@link enable} call. Enabling a plugin is full
 * process-level trust (see {@link PLUGIN_TRUST_MODEL}). Failures are wrapped in
 * {@link PluginLoadError}; disabling a plugin unwinds every effect it
 * registered in reverse order.
 * @class PluginLoaderService
 * @category Plugins
 * @example
 * ```typescript
 * const loader = new PluginLoaderService();
 * loader.initialize({ roots: ["./fixtures/plugins"] }, (plugin) =>
 *   createContext(plugin)
 * );
 * await loader.activateAll();
 * await loader.disable("my-plugin");
 * ```
 */
@service("harness-plugins")
export class PluginLoaderService extends Service {
  private config: PluginLoaderConfig = {};
  private readonly loader = new ObjectLoader({ family: "generic" });
  private readonly installed = new Map<string, LoadedPlugin>();
  private contextFactory?: BundleContextFactory;
  private initialized = false;

  constructor() {
    super();
  }

  /**
   * @description Configure plugin discovery and the bundle context factory
   * @param {PluginLoaderConfig} config - discovery roots, allowlist/kill-switch, and adapter alias.
   * @param {BundleContextFactory} factory - builds the per-plugin context.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @method
   * @memberOf PluginLoaderService
   */
  initialize(
    config: PluginLoaderConfig,
    factory: BundleContextFactory,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.config = { ...this.config, ...config };
    this.contextFactory = factory;
    this.initialized = true;
    log.info("Configured harness plugin loader", {
      roots: this.roots(),
      enabled: this.config.enabled ?? [],
      disabled: this.config.disabled ?? [],
      trustModel: PLUGIN_TRUST_MODEL,
    });
  }

  /**
   * @description Discover installed plugins without activating them
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<InstalledPlugin[]>} the discovered plugins.
   * @method
   * @memberOf PluginLoaderService
   */
  async discover(
    ...args: MaybeContextualArg<any>
  ): Promise<InstalledPlugin[]> {
    const { log } = (await this.logCtx(args, "discover", true)).for(
      this.discover
    );
    const found = new Map<string, InstalledPlugin>();
    for (const root of this.roots()) {
      const candidates = await this.scanRoot(root, log);
      for (const candidate of candidates) {
        if (found.has(candidate.name)) {
          log.debug(
            `Ignoring duplicate plugin "${candidate.name}" at ${candidate.directory}`
          );
          continue;
        }
        found.set(candidate.name, candidate);
      }
    }
    log.info(`Discovered ${found.size} harness plugin(s)`);
    return [...found.values()];
  }

  /**
   * @description Activate every discovered plugin that is allowlisted and not disabled
   * @summary A plugin activates only when its package name is in `enabled`;
   * `disabled` wins over the allowlist. Non-allowlisted plugins stay installed
   * and inactive until `enable()` is called explicitly.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus[]>} the resulting plugin statuses.
   * @method
   * @memberOf PluginLoaderService
   */
  async activateAll(
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus[]> {
    const { log } = (await this.logCtx(args, "activateAll", true)).for(
      this.activateAll
    );
    this.assertInitialized();
    const plugins = await this.discover(...args);
    const enabled = new Set(this.config.enabled ?? []);
    const disabled = new Set(this.config.disabled ?? []);
    for (const plugin of plugins) {
      if (!this.installed.has(plugin.name)) {
        this.installed.set(plugin.name, {
          plugin,
          bundles: [],
          disposers: [],
          enabled: false,
        });
      }
      if (disabled.has(plugin.name)) {
        log.info(`Plugin "${plugin.name}" is disabled by configuration`);
        continue;
      }
      if (!enabled.has(plugin.name)) {
        log.info(
          `Plugin "${plugin.name}" is not allowlisted; skipping activation`,
          {
            plugin: plugin.name,
            version: plugin.version,
            directory: plugin.directory,
          }
        );
        continue;
      }
      try {
        await this.activate(plugin.name, ...args);
      } catch (error) {
        const failure = asHarnessError(
          error,
          `Failed to activate plugin "${plugin.name}"`,
          "PluginLoadError"
        );
        const entry = this.installed.get(plugin.name);
        if (entry) entry.error = failure.message;
        log.error(`Failed to activate plugin "${plugin.name}"`, failure);
      }
    }
    return this.status(...args);
  }

  /**
   * @description Activate one installed plugin
   * @param {string} name - the plugin package name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginLoaderService
   */
  async activate(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "activate", true)).for(
      this.activate
    );
    this.assertInitialized();
    const entry = await this.entry(name, ...args);
    if (entry.enabled) return this.toStatus(entry);
    const factory = this.contextFactory;
    if (!factory) {
      throw new PluginLoadError(
        "The plugin loader has no bundle context factory"
      );
    }
    if (entry.bundles.length === 0) {
      entry.bundles = await this.resolveBundles(entry.plugin, log);
    }
    for (const resolved of entry.bundles) {
      const context = factory(resolved.plugin);
      const pending: Array<() => void> = [];
      try {
        const collector: BundleContext = {
          ...context,
          effect: (disposer: () => void) => {
            pending.push(disposer);
            entry.disposers.push(disposer);
          },
        };
        await resolved.bundle.register(collector);
        pending.length = 0;
        log.info(`Registered bundle "${resolved.bundle.name}" from plugin "${name}"`);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        const failure = asHarnessError(
          error,
          `Failed to register bundle "${resolved.bundle.name}" from plugin "${name}"`,
          "PluginLoadError"
        );
        const wrapped =
          failure instanceof PluginLoadError
            ? failure
            : new PluginLoadError(
                `Failed to register bundle "${resolved.bundle.name}" from plugin "${name}": ${detail}`
              );
        entry.error = wrapped.message;
        this.unwindPending(entry, pending, log);
        this.unwind(entry, log);
        throw wrapped;
      }
    }
    entry.enabled = true;
    entry.error = undefined;
    log.info("Activated harness plugin", {
      plugin: name,
      version: entry.plugin.version,
      directory: entry.plugin.directory,
      bundles: entry.bundles.map((resolved) => resolved.bundle.name),
      trustModel: PLUGIN_TRUST_MODEL,
    });
    return this.toStatus(entry);
  }

  /**
   * @description Disable one plugin and unwind its effects
   * @param {string} name - the plugin package name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginLoaderService
   */
  async disable(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "disable", true)).for(
      this.disable
    );
    const entry = await this.entry(name, ...args);
    this.unwind(entry, log);
    entry.enabled = false;
    log.info("Disabled harness plugin", {
      plugin: name,
      version: entry.plugin.version,
      directory: entry.plugin.directory,
      bundles: entry.bundles.length
        ? entry.bundles.map((resolved) => resolved.bundle.name)
        : [...entry.plugin.manifest.bundles],
    });
    return this.toStatus(entry);
  }

  /**
   * @description Enable one installed plugin
   * @param {string} name - the plugin package name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginLoaderService
   */
  async enable(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    return this.activate(name, ...args);
  }

  /**
   * @description List every discovered plugin and its state
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus[]>} the plugin statuses.
   * @method
   * @memberOf PluginLoaderService
   */
  async status(
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus[]> {
    const { log } = (await this.logCtx(args, "status", true)).for(
      this.status
    );
    if (!this.initialized) return [];
    const plugins = await this.discover(...args);
    for (const plugin of plugins) {
      if (!this.installed.has(plugin.name)) {
        this.installed.set(plugin.name, {
          plugin,
          bundles: [],
          disposers: [],
          enabled: false,
        });
      }
    }
    const statuses = [...this.installed.values()]
      .map((entry) => this.toStatus(entry))
      .sort((left, right) => left.name.localeCompare(right.name));
    log.debug(`Reporting ${statuses.length} plugin status(es)`);
    return statuses;
  }

  private roots(): string[] {
    const roots = [...(this.config.roots ?? [])];
    if (roots.length === 0) {
      roots.push(join(process.cwd(), "node_modules"));
    }
    return roots;
  }

  private assertInitialized(): void {
    if (!this.initialized) {
      throw new PluginLoadError(
        "PluginLoaderService.initialize(...) must run before plugin activation"
      );
    }
  }

  private async entry(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<LoadedPlugin> {
    if (!this.installed.has(name)) {
      await this.discover(...args);
    }
    const entry = this.installed.get(name);
    if (!entry) {
      throw new PluginLoadError(
        `No installed harness plugin named "${name}"`
      );
    }
    return entry;
  }

  private unwindPending(
    entry: LoadedPlugin,
    pending: Array<() => void>,
    log: { error: (message: string, error: unknown) => void }
  ): void {
    while (pending.length) {
      const dispose = pending.pop()!;
      const index = entry.disposers.lastIndexOf(dispose);
      if (index >= 0) entry.disposers.splice(index, 1);
      try {
        dispose();
      } catch (error) {
        log.error(
          `Failed to unwind an in-flight effect of plugin "${entry.plugin.name}"`,
          asHarnessError(
            error,
            `Failed to unwind an in-flight effect of plugin "${entry.plugin.name}"`,
            "PluginUnloadError"
          )
        );
      }
    }
  }

  private unwind(
    entry: LoadedPlugin,
    log: { error: (message: string, error: unknown) => void }
  ): void {
    while (entry.disposers.length) {
      const dispose = entry.disposers.pop()!;
      try {
        dispose();
      } catch (error) {
        log.error(
          `Failed to unwind an effect of plugin "${entry.plugin.name}"`,
          asHarnessError(
            error,
            `Failed to unwind an effect of plugin "${entry.plugin.name}"`,
            "PluginUnloadError"
          )
        );
      }
    }
  }

  private toStatus(entry: LoadedPlugin): PluginStatus {
    return {
      name: entry.plugin.name,
      version: entry.plugin.version,
      directory: entry.plugin.directory,
      bundles: entry.bundles.length
        ? entry.bundles.map((resolved) => resolved.bundle.name)
        : [...entry.plugin.manifest.bundles],
      enabled: entry.enabled,
      trustModel: PLUGIN_TRUST_MODEL,
      ...(entry.error ? { error: entry.error } : {}),
    };
  }

  private async scanRoot(
    rawRoot: string,
    log: { debug: (message: string) => void; warn: (message: string) => void }
  ): Promise<InstalledPlugin[]> {
    const root = resolve(rawRoot);
    const directories: string[] = [];
    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch {
      log.debug(`Plugin root "${root}" does not exist; skipping`);
      return [];
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.name === "node_modules") continue;
      if (entry.name.startsWith("@")) {
        const scoped = join(root, entry.name);
        if (!(await this.isDirectory(scoped, entry))) continue;
        let children;
        try {
          children = await readdir(scoped, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const child of children) {
          const childPath = join(scoped, child.name);
          if (await this.isDirectory(childPath, child)) {
            directories.push(childPath);
          }
        }
        continue;
      }
      const candidate = join(root, entry.name);
      if (await this.isDirectory(candidate, entry)) {
        directories.push(candidate);
      }
    }
    for (const directory of this.config.pluginDirs ?? []) {
      directories.push(resolve(directory));
    }
    const plugins: InstalledPlugin[] = [];
    for (const directory of directories) {
      const plugin = await this.readPackage(directory, log);
      if (plugin) plugins.push(plugin);
    }
    return plugins;
  }

  private async isDirectory(
    path: string,
    entry: { isDirectory(): boolean; isSymbolicLink(): boolean }
  ): Promise<boolean> {
    if (entry.isDirectory()) return true;
    if (!entry.isSymbolicLink()) return false;
    try {
      return (await stat(path)).isDirectory();
    } catch {
      return false;
    }
  }

  private async readPackage(
    directory: string,
    log: { debug: (message: string) => void }
  ): Promise<InstalledPlugin | undefined> {
    let manifest: HarnessPluginPackageManifest;
    try {
      manifest = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8")
      ) as HarnessPluginPackageManifest;
    } catch {
      return undefined;
    }
    const plugin = manifest?.decaf?.harness?.plugin;
    if (!plugin) return undefined;
    const name =
      typeof (manifest as Record<string, any>).name === "string"
        ? (manifest as Record<string, any>).name
        : directory;
    if (
      !Array.isArray(plugin.bundles) ||
      plugin.bundles.length === 0 ||
      !plugin.bundles.every((entry) => typeof entry === "string")
    ) {
      log.debug(`${MANIFEST_FIELD} on "${name}" has no bundle list; skipping`);
      return undefined;
    }
    log.debug(`Discovered harness plugin "${name}"`);
    return {
      name,
      version:
        typeof (manifest as Record<string, any>).version === "string"
          ? (manifest as Record<string, any>).version
          : "0.0.0",
      directory,
      manifest: { bundles: [...plugin.bundles] },
    };
  }

  private async resolveBundles(
    plugin: InstalledPlugin,
    log: { info: (message: string) => void; debug: (message: string, meta?: any) => void }
  ): Promise<ResolvedBundle[]> {
    const require = createRequire(join(plugin.directory, "package.json"));
    const bundles: ResolvedBundle[] = [];
    for (const entry of plugin.manifest.bundles) {
      let resolved: string;
      try {
        resolved = require.resolve(entry);
      } catch (error) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" bundle "${entry}" cannot be resolved: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      let namespace: Readonly<Record<string, unknown>>;
      try {
        namespace = await this.loader.loadModule(pathToFileURL(resolved).href);
      } catch (error) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" bundle "${entry}" failed to import: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      const candidates = collectBundles(namespace);
      if (candidates.length === 0) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" bundle "${entry}" does not export a HarnessBundle`
        );
      }
      for (const bundle of candidates) {
        bundles.push({ plugin, bundle });
        log.info(
          `Resolved bundle "${bundle.name}" from plugin "${plugin.name}"`
        );
      }
    }
    return bundles;
  }
}

/**
 * @description Collect bundle exports from an imported module namespace
 * @param {Readonly<Record<string, unknown>>} namespace - the module namespace.
 * @return {HarnessBundle[]} the bundle candidates.
 * @function collectBundles
 * @category Plugins
 */
export function collectBundles(
  namespace: Readonly<Record<string, unknown>>
): HarnessBundle[] {
  const fromList = (
    value: unknown
  ): HarnessBundle[] =>
    Array.isArray(value) ? value.filter(isHarnessBundle) : [];
  const explicit = fromList(namespace.bundles);
  if (explicit.length) return explicit;
  const fromDefault = fromList(namespace.default);
  if (fromDefault.length) return fromDefault;
  if (isHarnessBundle(namespace.default)) return [namespace.default];
  const named = Object.entries(namespace)
    .filter(([key]) => key !== "default" && key !== "__esModule")
    .map(([, value]) => value)
    .filter(isHarnessBundle);
  return named;
}

/**
 * @description Ensure a model is registered with the active adapter
 * @summary Used by the default bundle context so plugin models participate in
 * the generated REST surface. Model flavour registration is process-wide, so
 * the returned disposer only logs its unavailability rather than pretending the
 * route can be withdrawn from a running Nest application.
 * @param {string} adapterAlias - the active adapter alias.
 * @param {ModelConstructor} model - the model to register.
 * @return {function(): void} a disposer that logs rather than withdrawing the
 * registration.
 * @function registerAdapterModel
 * @category Plugins
 */
export function registerAdapterModel<M extends Model<boolean>>(
  adapterAlias: string | undefined,
  model: ModelConstructor<M>
): () => void {
  Repository.forModel<M, Repo<M>>(model, adapterAlias);
  return () =>
    Logging.for("HarnessPluginLoader").debug(
      `Adapter model ${model.name} cannot be withdrawn from a running application`
    );
}
