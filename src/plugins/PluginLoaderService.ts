import "reflect-metadata";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import {
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Model, ModelConstructor } from "@decaf-ts/decorator-validation";
import type {
  PluginContribution,
  PluginDefinition,
} from "@decaf-ts/ui-decorators/plugin";
import { ObjectLoader } from "@decaf-ts/integrations/loader";
import { Logging } from "@decaf-ts/logging";
import { withHarnessContext } from "../core/context";
import { asHarnessError, PluginLoadError } from "../shared/errors";
import type { LlmProviderContribution } from "../shared/llm/decorators";
import {
  collectModuleContributions,
  collectModuleLlmProviders,
  collectPluginBundles,
  collectPluginDefinitions,
  createPluginContext,
} from "./contributions/context";
import { ContributionRegistry } from "./contributions/ContributionRegistry";
import { CommandRegistry } from "./commands/CommandRegistry";
import {
  capabilitiesForManifest,
  restrictBundleContext,
} from "./capabilities";
import {
  isHarnessBundle,
  PLUGIN_TRUST_MODEL,
  type BundleContext,
  type HarnessBundle,
  type HarnessPluginPackageManifest,
  type InstalledPlugin,
  type PluginLoadingMode,
  type PluginStatus,
  type ResolvedBundle,
} from "./types";

/**
 * @description Loader configuration
 * @summary `enabled` is the boot-activation allowlist and `disabled` is the
 * kill-switch; both compare against the installed package name.
 * @interface PluginLoaderConfig
 * @category Plugins
 */
export interface PluginLoaderConfig {
  /**
   * npm-module roots scanned for installed plugin packages. Each child (and
   * each `@scope/name` child) is a `node_modules`-shaped plugin directory.
   */
  roots?: string[];
  /**
   * Compiled-source roots scanned for plugin packages loaded in place. Each
   * child is a built plugin package folder (for example the harness
   * `plugins/*` folders). These are NOT npm workspaces: a harness workspace is
   * a folder on disk that an agent can browse, while these roots only describe
   * where compiled plugin packages live.
   */
  sourceRoots?: string[];
  /**
   * Individual plugin package directories scanned in addition to `roots`.
   * These are always treated as compiled-source packages.
   */
  pluginDirs?: string[];
  /**
   * How plugins are loaded: `source` from compiled packages in place, `npm`
   * from npm-installed modules, or `auto` to derive the mode from the
   * configured source roots/directories. The resolved mode gates creator mode,
   * which is only available in `source` mode.
   */
  loadingMode?: PluginLoadingMode | "auto";
  /** Allowlist of package names that may activate during `activateAll()`. */
  enabled?: string[];
  /** Kill-switch of package names that never activate, even when allowlisted. */
  disabled?: string[];
  /** Adapter alias plugin models are registered against. */
  adapterAlias?: string;
  /**
   * Directory that receives `install(...)` placements. Defaults to the first
   * configured root and then to `~/.decaf-harness/plugins`.
   */
  installRoot?: string;
  /** npm registry URLs tried in order when a remote package install runs. */
  registries?: string[];
  /** Server-plane contribution catalog shared with the catalog endpoint. */
  contributions?: ContributionRegistry;
  /**
   * Persists an explicit operator enable/disable so the next boot honours it.
   * Internal unwinding during shutdown, remove, and update never calls it.
   */
  persistEnabled?: (name: string, enabled: boolean) => void | Promise<void>;
}

/**
 * @description Options accepted by {@link PluginLoaderService.install}
 * @summary `registry` is tried before the configured registry fallback list;
 * `root` overrides the install directory for one call. Installed packages are
 * never activated implicitly: the boot allowlist and explicit `enable(...)`
 * remain the only activation paths.
 * @interface PluginInstallOptions
 * @category Plugins
 */
export interface PluginInstallOptions {
  /** Registry URL to try before the configured fallbacks. */
  registry?: string;
  /** Directory that receives the package; defaults to the configured install root. */
  root?: string;
  /**
   * Register a local directory in place instead of copying it into the
   * `node_modules`-shaped install root. Requires a local `file:`/path spec.
   * The directory becomes a discovered compiled-source plugin package.
   */
  inPlace?: boolean;
}

/**
 * @description Creates the bundle context for one installed plugin
 * @typedef BundleContextFactory
 * @category Plugins
 */
export type BundleContextFactory = (
  plugin: InstalledPlugin
) => BundleContext;

interface ResolvedModules {
  bundles: ResolvedBundle[];
  contributions: PluginContribution[];
  definitions: PluginDefinition[];
  llmProviders: LlmProviderContribution[];
}

interface LoadedPlugin {
  plugin: InstalledPlugin;
  bundles: ResolvedBundle[];
  contributions: PluginContribution[];
  definitions: PluginDefinition[];
  llmProviders: LlmProviderContribution[];
  disposers: Array<() => void>;
  alwaysDisposers: Array<() => void>;
  alwaysRegistered: boolean;
  enabled: boolean;
  error?: string;
}

const MANIFEST_FIELD = "decaf.plugin";
const execFileAsync = promisify(execFile);
const DEFAULT_PLUGIN_INSTALL_TIMEOUT_MS = 120_000;

/**
 * Creator mode is only available when plugins load from compiled source in
 * place. The npm-module loading mode must boot without it and without a boot
 * error.
 */
const CREATOR_PLUGIN_NAME = "@decaf-ts/harness-creator";
const CREATOR_PLUGIN_ID = "creator";

const NPM_PACKAGE_NAME_PATTERN =
  /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

function validatePluginPackageName(name: unknown): string {
  const value = typeof name === "string" ? name : "";
  const fail = (reason: string): never => {
    throw new PluginLoadError(
      `Invalid plugin package name "${String(name)}": ${reason}`
    );
  };
  if (!value) fail("a package name is required");
  if (value !== value.trim()) fail("leading or trailing whitespace is not allowed");
  if (value.length > 214) fail("the name exceeds 214 characters");
  if (value === "." || value === "..") fail("path traversal is not allowed");
  if (value.startsWith(".") || value.startsWith("_"))
    fail("the name cannot start with a period or underscore");
  if (value === "node_modules" || value === "favicon.ico")
    fail("the name is reserved by npm");
  if (!NPM_PACKAGE_NAME_PATTERN.test(value))
    fail(
      "names must be lowercase, URL-safe, and either unscoped or a single @scope/name pair"
    );
  return value;
}

function isInsideRoot(root: string, target: string): boolean {
  const relationship = relative(resolve(root), resolve(target));
  return (
    relationship.length === 0 ||
    (!relationship.startsWith("..") && !isAbsolute(relationship))
  );
}

function uniquePaths(values: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || !value.trim()) continue;
    const resolved = resolve(value);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    result.push(resolved);
  }
  return result;
}

function redactRegistryUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.username || url.password) {
      url.username = "***";
      url.password = "***";
    }
    return url.toString();
  } catch {
    return value.replace(/\/\/[^/@\s]*@/g, "//***@");
  }
}

function redactCredentials(value: string): string {
  return value.replace(/\/\/[^/\s@]+@/g, "//***@");
}

function validateRegistryUrl(registry: string): string {
  let url: URL;
  try {
    url = new URL(registry);
  } catch {
    throw new PluginLoadError(
      `Plugin registry "${redactRegistryUrl(registry)}" is not a valid URL`
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PluginLoadError(
      `Plugin registry "${redactRegistryUrl(registry)}" must use http or https`
    );
  }
  if (url.username || url.password) {
    throw new PluginLoadError(
      `Plugin registry "${redactRegistryUrl(registry)}" must not embed credentials`
    );
  }
  return registry;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (entry) => typeof entry === "string"
  );
}

function packageEntryModule(manifest: Record<string, any>): string | undefined {
  if (typeof manifest.main === "string" && manifest.main.length) {
    return manifest.main;
  }
  const exportsField = manifest.exports;
  if (typeof exportsField === "string") return exportsField;
  if (!exportsField || typeof exportsField !== "object") return undefined;
  const pick = (value: unknown): string | undefined => {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return undefined;
    const record = value as Record<string, unknown>;
    return (
      pick(record.default) ??
      pick(record.import) ??
      pick(record.require) ??
      pick(record.node)
    );
  };
  return pick((exportsField as Record<string, unknown>)["."]);
}

function isCommonJsHost(): boolean {
  return (
    typeof module !== "undefined" &&
    typeof (module as { exports?: unknown }).exports !== "undefined"
  );
}

function resolveCommonJsPluginEntry(
  esmEntry: string,
  require: ReturnType<typeof createRequire>
): string | undefined {
  const match = /^(.*)[\\/]lib[\\/]esm[\\/](.+)\.js$/.exec(esmEntry);
  if (!match) return undefined;
  const candidate = join(match[1], "lib", "cjs", `${match[2]}.cjs`);
  try {
    return require.resolve(candidate);
  } catch {
    return undefined;
  }
}

function requirePluginModule(
  resolved: string,
  require: ReturnType<typeof createRequire>
): Readonly<Record<string, unknown>> {
  delete require.cache[resolved];
  return require(resolved) as Readonly<Record<string, unknown>>;
}

/**
 * @description Discovers and mounts harness plugin packages
 * @summary A harness plugin is an npm package whose `package.json` declares
 * `decaf.plugin.bundles`. The loader discovers installed packages on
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
  private readonly moduleCacheFiles = new Map<
    string,
    { key: string; path: string }
  >();
  private readonly installSources = new Map<string, string>();
  private contributions = new ContributionRegistry();
  private readonly commandHandlers = new CommandRegistry();
  private contextFactory?: BundleContextFactory;
  private initialized = false;
  private resolvedLoadingMode: PluginLoadingMode = "npm";

  constructor() {
    super();
  }

  get contributionRegistry(): ContributionRegistry {
    return this.contributions;
  }

  /**
   * @description Registry of executable plugin command handlers
   * @summary Shared with the dispatcher and stamped per plugin by
   * {@link createPluginContext}; disabling a plugin unwinds its handlers.
   * @return {CommandRegistry} the live command handler registry.
   */
  get commands(): CommandRegistry {
    return this.commandHandlers;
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
    this.config = {
      ...this.config,
      ...config,
      ...(config.enabled ? { enabled: [...config.enabled] } : {}),
      ...(config.disabled ? { disabled: [...config.disabled] } : {}),
      ...(config.roots ? { roots: [...config.roots] } : {}),
      ...(config.registries ? { registries: [...config.registries] } : {}),
    };
    if (config.contributions) this.contributions = config.contributions;
    this.contextFactory = factory;
    this.resolvedLoadingMode = this.resolveLoadingMode();
    this.initialized = true;
    log.info("Configured harness plugin loader", {
      loadingMode: this.resolvedLoadingMode,
      sourceRoots: this.sourceRoots(),
      npmRoots: this.roots(),
      enabled: this.config.enabled ?? [],
      disabled: this.config.disabled ?? [],
      trustModel: PLUGIN_TRUST_MODEL,
    });
  }

  /**
   * @description Resolved plugin loading mode
   * @summary `source` when plugins load from compiled package folders in
   * place, `npm` when they load from npm-installed modules. Creator mode is
   * only available in `source` mode.
   * @return {PluginLoadingMode} the resolved loading mode.
   * @method
   */
  get loadingMode(): PluginLoadingMode {
    return this.resolvedLoadingMode;
  }

  /**
   * @description Discover installed plugins without activating them
   * @summary Re-scans every configured root and refreshes the cached plugin
   * record only while the plugin is disabled. If an enabled plugin's resolved
   * directory moved, discovery records the failure on the entry and keeps the
   * active instance instead of silently re-pointing it mid-flight.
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
    const consider = (plugin: InstalledPlugin): void => {
      if (found.has(plugin.name)) {
        log.debug(
          `Ignoring duplicate plugin "${plugin.name}" at ${plugin.directory}`
        );
        return;
      }
      found.set(plugin.name, plugin);
    };
    // Compiled-source packages are discovered first so an in-place build wins
    // over an npm-installed copy of the same package. This is what makes the
    // source path first-class and removes any dependency on npm workspaces.
    for (const root of this.sourceRoots()) {
      for (const candidate of await this.scanRoot(root, "source", log)) {
        consider(candidate);
      }
    }
    for (const directory of this.config.pluginDirs ?? []) {
      const plugin = await this.readPackage(resolve(directory), "source", log);
      if (plugin) consider(plugin);
    }
    for (const root of this.roots()) {
      for (const candidate of await this.scanRoot(root, "npm", log)) {
        consider(candidate);
      }
    }
    for (const plugin of found.values()) {
      const entry = this.installed.get(plugin.name);
      if (!entry || entry.plugin.directory === plugin.directory) continue;
      if (entry.enabled) {
        const message =
          `Plugin "${plugin.name}" moved from "${entry.plugin.directory}" to ` +
          `"${plugin.directory}" while enabled; refusing to re-point the active instance`;
        entry.error = message;
        log.warn(message);
        continue;
      }
      entry.plugin = plugin;
      entry.bundles = [];
      entry.contributions = [];
      entry.definitions = [];
      entry.llmProviders = [];
    }
    for (const [name, entry] of [...this.installed]) {
      if (found.has(name)) continue;
      if (await this.pathExists(entry.plugin.directory)) continue;
      if (entry.enabled) this.unwind(entry, log);
      this.installed.delete(name);
      this.moduleCacheFiles.delete(entry.plugin.directory);
      log.info(`Pruned stale plugin "${name}"`, {
        directory: entry.plugin.directory,
      });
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
          contributions: [],
          definitions: [],
          llmProviders: [],
          disposers: [],
          alwaysDisposers: [],
          alwaysRegistered: false,
          enabled: false,
        });
      }
      const current = this.installed.get(plugin.name)!;
      if (disabled.has(plugin.name)) {
        await this.registerAlwaysBestEffort(current, log);
        log.info(`Plugin "${plugin.name}" is disabled by configuration`);
        continue;
      }
      if (!enabled.has(plugin.name)) {
        await this.registerAlwaysBestEffort(current, log);
        log.info(
          `Plugin "${plugin.name}" is not allowlisted; skipping activation`,
          {
            plugin: plugin.name,
            version: plugin.version,
            directory: plugin.directory,
            loadingMode: this.resolvedLoadingMode,
          }
        );
        continue;
      }
      if (this.isCreatorPlugin(plugin) && !this.creatorModeAvailable()) {
        // Never fail boot: npm-module mode simply has no creator mode.
        await this.registerAlwaysBestEffort(current, log);
        log.info(
          `Creator mode is unavailable in ${this.resolvedLoadingMode} loading mode; skipping plugin "${plugin.name}"`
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
    if (this.isCreatorPlugin(entry.plugin) && !this.creatorModeAvailable()) {
      throw new PluginLoadError(
        `Creator mode is only available when plugins load from compiled source ` +
          `(loading mode "${this.resolvedLoadingMode}"); enable it in source mode or install the harness from source`
      );
    }
    const factory = this.contextFactory;
    if (!factory) {
      throw new PluginLoadError(
        "The plugin loader has no bundle context factory"
      );
    }
    await this.registerAlways(entry, log);
    const pluginId = entry.plugin.manifest.id ?? entry.plugin.name;
    const pending: Array<() => void> = [];
    const collect = (disposer: () => void) => {
      pending.push(disposer);
      entry.disposers.push(disposer);
    };
    const fullContext = createPluginContext(
      { ...factory(entry.plugin), effect: collect },
      this.contributions,
      pluginId,
      this.commandHandlers
    );
    const capabilities = capabilitiesForManifest(entry.plugin.manifest);
    const context = capabilities
      ? restrictBundleContext(fullContext, capabilities)
      : fullContext;
    const allowsPanels = !capabilities || capabilities.has("panels");
    try {
      if (allowsPanels) {
        for (const contribution of entry.contributions) {
          collect(this.contributions.register(contribution, { pluginId }));
        }
      }
      for (const contribution of entry.llmProviders) {
        collect(context.registerLlmProvider!(contribution));
      }
      for (const definition of entry.definitions) {
        const result = await definition.setup(context);
        if (typeof result === "function") collect(result);
      }
      for (const resolved of entry.bundles) {
        await resolved.bundle.register(context);
      }
      pending.length = 0;
      log.info(`Registered plugin "${name}"`, {
        bundles: entry.bundles.map((resolved) => resolved.bundle.name),
        contributions: entry.contributions.length,
        definitions: entry.definitions.length,
        llmProviders: entry.llmProviders.length,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const failure = asHarnessError(
        error,
        `Failed to register plugin "${name}"`,
        "PluginLoadError"
      );
      const wrapped =
        failure instanceof PluginLoadError
          ? failure
          : new PluginLoadError(
              `Failed to register plugin "${name}": ${detail}`
            );
      entry.error = wrapped.message;
      this.unwindPending(entry, pending, log);
      this.unwind(entry, log);
      throw wrapped;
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
   * @description Whether a plugin name may activate at boot
   * @summary True when the name is in the allowlist and not in the
   * kill-switch; `disabled` wins over `enabled`.
   * @param {string} name - the plugin package name.
   * @return {boolean} true when the plugin is allowlisted.
   * @method
   */
  isAllowlisted(name: string): boolean {
    const plugin = name.trim();
    if (!plugin) return false;
    const disabled = new Set(this.config.disabled ?? []);
    if (disabled.has(plugin)) return false;
    return new Set(this.config.enabled ?? []).has(plugin);
  }

  /**
   * @description Live activation state of a managed plugin
   * @summary Reads the in-memory loader entry rather than re-scanning disk, so
   * an HTTP gate can decide synchronously whether a plugin's routes should
   * answer. Returns `undefined` for names the loader does not manage, such as
   * the built-in harness profile, which callers treat as "not gated".
   * @param {string} name - the plugin package name.
   * @return {boolean | undefined} `true` when active, `false` when installed but
   * disabled, `undefined` when unmanaged.
   * @method
   */
  isEnabled(name: string): boolean | undefined {
    const plugin = name.trim();
    if (!plugin) return undefined;
    const entry = this.installed.get(plugin);
    if (!entry) return undefined;
    return entry.enabled === true;
  }

  /**
   * @description Snapshot the loader's allowlist and discovery configuration
   * @return {Object} detached enabled/disabled/roots/registries lists.
   * @method
   */
  configSnapshot(): {
    enabled: string[];
    disabled: string[];
    loadingMode: PluginLoadingMode;
    roots: string[];
    sourceRoots: string[];
    registries: string[];
  } {
    return {
      enabled: [...(this.config.enabled ?? [])],
      disabled: [...(this.config.disabled ?? [])],
      loadingMode: this.resolvedLoadingMode,
      roots: this.roots(),
      sourceRoots: [
        ...this.sourceRoots(),
        ...uniquePaths(this.config.pluginDirs ?? []),
      ],
      registries: [...(this.config.registries ?? [])],
    };
  }

  /**
   * @description Set an operator-controlled enable state and persist it
   * @summary Updates the in-memory allowlist and kill-switch, activates or
   * unwinds the plugin, then calls the configured `persistEnabled` hook so the
   * next boot honours the choice. Enabling removes the name from the
   * kill-switch; disabling removes it from the allowlist. Internal shutdown,
   * remove, and update paths keep using {@link disable} directly and therefore
   * never persist.
   * @param {string} name - the plugin package name.
   * @param {boolean} enabled - the desired state.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   */
  async setEnabled(
    name: string,
    enabled: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const plugin = name.trim();
    if (!plugin) {
      throw new PluginLoadError("A plugin name is required");
    }
    const beforeEnabled = [...(this.config.enabled ?? [])];
    const beforeDisabled = [...(this.config.disabled ?? [])];
    if (enabled) {
      this.config.disabled = beforeDisabled.filter((entry) => entry !== plugin);
      this.config.enabled = [
        ...beforeEnabled.filter((entry) => entry !== plugin),
        plugin,
      ];
    } else {
      this.config.enabled = beforeEnabled.filter((entry) => entry !== plugin);
      this.config.disabled = [
        ...beforeDisabled.filter((entry) => entry !== plugin),
        plugin,
      ];
    }
    let status: PluginStatus;
    try {
      status = enabled
        ? await this.enable(plugin, ...args)
        : await this.disable(plugin, ...args);
    } catch (error) {
      this.config.enabled = beforeEnabled;
      this.config.disabled = beforeDisabled;
      throw error;
    }
    if (this.config.persistEnabled) {
      try {
        await this.config.persistEnabled(plugin, enabled);
      } catch (error) {
        this.config.enabled = beforeEnabled;
        this.config.disabled = beforeDisabled;
        throw asHarnessError(
          error,
          `Failed to persist the enabled state for plugin "${plugin}"`,
          "PluginManagementError"
        );
      }
    }
    return status;
  }

  /**
   * @description Install a plugin package without activating it
   * @summary Accepts an npm spec (`name`, `name@version`, scoped names) or an
   * absolute/relative directory. Remote specs are fetched with `npm install`
   * into a staging directory; local directories are copied. Both paths stage
   * under the install root, validate `decaf.plugin` after placement, and
   * atomically rename into the final `node_modules`-shaped location. A failed
   * install removes the staging tree and restores any replaced directory.
   * Installation never activates the plugin: the allowlist and explicit
   * {@link enable} remain the only activation paths. Installing a plugin grants
   * it process-level trust once it is enabled, exactly like any discovered
   * package (see {@link PLUGIN_TRUST_MODEL}).
   * @param {string} spec - npm spec or local directory to install.
   * @param {PluginInstallOptions} [options] - registry and root overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the installed plugin status (disabled).
   * @throws {PluginLoadError} when the spec is invalid, the package cannot be
   * fetched or validated, or a plugin is already installed at the target.
   * @method
   * @memberOf PluginLoaderService
   */
  async install(
    spec: string,
    options: PluginInstallOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "install", true)).for(
      this.install
    );
    if (options.inPlace) {
      return this.installInPlace(spec, args, log);
    }
    const root = resolve(options.root ?? this.installRoot());
    const plugin = await this.installPackage(spec, root, false, options, log);
    this.installSources.set(plugin.name, spec);
    await this.discover(...args);
    if (!this.installed.has(plugin.name)) {
      this.installed.set(plugin.name, {
        plugin,
        bundles: [],
        contributions: [],
        definitions: [],
        llmProviders: [],
        disposers: [],
        alwaysDisposers: [],
        alwaysRegistered: false,
        enabled: false,
      });
    }
    log.info(`Installed harness plugin "${plugin.name}"`, {
      version: plugin.version,
      directory: plugin.directory,
      trustModel: PLUGIN_TRUST_MODEL,
    });
    return this.toStatus(this.installed.get(plugin.name)!);
  }

  /**
   * @description Register a compiled-source plugin directory in place
   * @summary The first-class "compiled source" install path: the local package
   * folder is validated and added to the loader's source directories without
   * copying it into a `node_modules`-shaped staging tree. This is what lets the
   * harness load plugins from the folders they are built in and removes the
   * npm-workspaces requirement. Installation never activates the plugin.
   * @param {string} spec - local `file:`/path directory to register.
   * @param {MaybeContextualArg[]} args - optional decaf context arguments.
   * @param {object} log - scoped logger.
   * @return {Promise<PluginStatus>} the registered plugin status (disabled).
   */
  private async installInPlace(
    spec: string,
    args: MaybeContextualArg<any>[],
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<PluginStatus> {
    if (!this.isLocalSpec(spec)) {
      throw new PluginLoadError(
        `In-place installs require a local plugin directory; "${spec}" is an npm spec`
      );
    }
    const directory = resolve(spec.replace(/^file:/, ""));
    const plugin = await this.readPackage(directory, "source", log);
    if (!plugin) {
      throw new PluginLoadError(
        `Local plugin source "${directory}" has no ${MANIFEST_FIELD} manifest`
      );
    }
    const existing = this.installed.get(plugin.name);
    if (existing && resolve(existing.plugin.directory) !== directory) {
      throw new PluginLoadError(
        `Plugin "${plugin.name}" is already registered from "${existing.plugin.directory}"; remove it before registering "${directory}"`
      );
    }
    this.config.pluginDirs = uniquePaths([
      ...(this.config.pluginDirs ?? []),
      directory,
    ]);
    if (!this.config.loadingMode || this.config.loadingMode === "auto") {
      this.resolvedLoadingMode = this.resolveLoadingMode();
    }
    this.installSources.set(plugin.name, directory);
    await this.discover(...args);
    if (!this.installed.has(plugin.name)) {
      this.installed.set(plugin.name, {
        plugin,
        bundles: [],
        contributions: [],
        definitions: [],
        llmProviders: [],
        disposers: [],
        alwaysDisposers: [],
        alwaysRegistered: false,
        enabled: false,
      });
    }
    log.info(`Registered in-place source plugin "${plugin.name}"`, {
      version: plugin.version,
      directory: plugin.directory,
      loadingMode: "source",
    });
    return this.toStatus(this.installed.get(plugin.name)!);
  }

  /**
   * @description Remove an installed plugin after unwinding its effects
   * @summary Disables the plugin first so every registered effect is unwound,
   * then deletes its package directory. The package must live under a
   * configured discovery root or the install root; built-in packages such as
   * the harness itself cannot be removed. Removing a plugin removes its
   * process-level trust boundary with it.
   * @param {string} name - the plugin package name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the status of the removed plugin.
   * @throws {PluginLoadError} when the plugin is unknown or lives outside the
   * managed roots.
   * @method
   * @memberOf PluginLoaderService
   */
  async remove(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "remove", true)).for(this.remove);
    const entry = await this.entry(name, ...args);
    const directory = resolve(entry.plugin.directory);
    if (!this.isManagedDirectory(directory)) {
      throw new PluginLoadError(
        `Plugin "${name}" lives outside the managed plugin roots and cannot be removed`
      );
    }
    const status = this.toStatus(entry);
    if (entry.enabled) await this.disable(name, ...args);
    this.unwindAlways(entry, log);
    try {
      await rm(directory, { recursive: true, force: true });
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        `Failed to remove plugin "${name}" from "${directory}"`,
        "PluginManagementError"
      );
    }
    this.installed.delete(name);
    this.installSources.delete(name);
    log.info(`Removed harness plugin "${name}"`, { directory });
    return { ...status, enabled: false, bundles: [] };
  }

  /**
   * @description Reinstall a plugin while preserving its enable state
   * @summary Disables a running plugin, reinstalls its original install spec,
   * and re-enables it when it was enabled. When the source is unknown the
   * resolved version is pinned (`name@<installed version>`) rather than
   * floating to `latest`, so an update is reproducible unless the caller
   * installs a new spec explicitly. The replacement is staged and validated
   * before it swaps into place; when installation fails the previous directory
   * is restored and the plugin is re-enabled.
   * @param {string} name - the plugin package name.
   * @param {PluginInstallOptions} [options] - registry and root overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status.
   * @throws {PluginLoadError} when the plugin is unknown or the update fails.
   * @method
   * @memberOf PluginLoaderService
   */
  async update(
    name: string,
    options: PluginInstallOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "update", true)).for(
      this.update
    );
    const entry = await this.entry(name, ...args);
    const wasEnabled = entry.enabled;
    const directory = resolve(entry.plugin.directory);
    const spec =
      this.installSources.get(name) ?? `${name}@${entry.plugin.version}`;
    const root = options.root ?? this.rootFor(directory) ?? this.installRoot();
    if (wasEnabled) await this.disable(name, ...args);
    try {
      const plugin = await this.installPackage(spec, root, true, options, log);
      this.installSources.set(plugin.name, spec);
      this.unwindAlways(entry, log);
      this.installed.set(plugin.name, {
        plugin,
        bundles: [],
        contributions: [],
        definitions: [],
        llmProviders: [],
        disposers: [],
        alwaysDisposers: [],
        alwaysRegistered: false,
        enabled: false,
      });
      await this.discover(...args);
      if (wasEnabled) await this.activate(name, ...args);
      log.info(`Updated harness plugin "${name}"`, {
        version: plugin.version,
        enabled: wasEnabled,
      });
      const updated = this.installed.get(plugin.name);
      return updated
        ? this.toStatus(updated)
        : {
            name: plugin.name,
            id: plugin.manifest.id ?? plugin.name,
            version: plugin.version,
            directory: plugin.directory,
            bundles: [...plugin.manifest.bundles],
            enabled: wasEnabled,
            trustModel: PLUGIN_TRUST_MODEL,
          };
    } catch (error: unknown) {
      if (wasEnabled && this.installed.has(name)) {
        try {
          await this.activate(name, ...args);
        } catch {
          // The failure below is the authoritative outcome.
        }
      }
      throw asHarnessError(
        error,
        `Failed to update plugin "${name}"`,
        "PluginManagementError"
      );
    }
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
          contributions: [],
          definitions: [],
          llmProviders: [],
          disposers: [],
          alwaysDisposers: [],
          alwaysRegistered: false,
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

  /**
   * @description npm-module roots scanned for installed plugin packages
   * @summary Defaults to `process.cwd()/node_modules` plus the install root.
   * These are ordinary npm module trees, not harness workspaces and not npm
   * workspace definitions.
   * @return {string[]} the npm-module roots.
   */
  private roots(): string[] {
    const roots = [...(this.config.roots ?? [])];
    if (roots.length === 0) {
      roots.push(join(process.cwd(), "node_modules"));
    }
    const installRoot = this.installRoot();
    if (!roots.some((root) => resolve(root) === resolve(installRoot))) {
      roots.push(installRoot);
    }
    return roots;
  }

  /**
   * @description Compiled-source package roots scanned in place
   * @summary These are plugin package folders (for example the harness
   * `plugins/*` build outputs). They do not depend on npm workspaces and are
   * never copied into a `node_modules`-shaped staging directory.
   * @return {string[]} the compiled-source roots.
   */
  private sourceRoots(): string[] {
    return uniquePaths(this.config.sourceRoots ?? []);
  }

  private resolveLoadingMode(): PluginLoadingMode {
    const configured = this.config.loadingMode;
    if (configured === "source" || configured === "npm") return configured;
    if ((this.config.sourceRoots?.length ?? 0) > 0) return "source";
    if ((this.config.pluginDirs?.length ?? 0) > 0) return "source";
    return "npm";
  }

  /**
   * @description Whether creator mode can be offered
   * @summary Creator mode is only available when plugins load from compiled
   * source in place. In npm-module mode it is unavailable and must never fail
   * boot.
   * @return {boolean} true when creator mode is available.
   */
  private creatorModeAvailable(): boolean {
    return this.resolvedLoadingMode === "source";
  }

  private isCreatorPlugin(plugin: InstalledPlugin): boolean {
    return (
      plugin.manifest.id === CREATOR_PLUGIN_ID ||
      plugin.name === CREATOR_PLUGIN_NAME
    );
  }

  private installRoot(): string {
    if (this.config.installRoot) return resolve(this.config.installRoot);
    const first = this.config.roots?.[0];
    if (first) return resolve(first);
    return join(homedir(), ".decaf-harness", "plugins");
  }

  private rootFor(directory: string): string | undefined {
    const target = resolve(directory);
    return this.roots()
      .map((root) => resolve(root))
      .filter((root) => this.isInside(root, target))
      .sort((left, right) => right.length - left.length)[0];
  }

  private isManagedDirectory(directory: string): boolean {
    const target = resolve(directory);
    return this.roots().some((root) => {
      const resolved = resolve(root);
      return resolved !== target && this.isInside(resolved, target);
    });
  }

  private isInside(root: string, target: string): boolean {
    const resolvedRoot = resolve(root).replace(/[\\/]+$/, "");
    const resolvedTarget = resolve(target);
    return (
      resolvedTarget === resolvedRoot ||
      resolvedTarget.startsWith(`${resolvedRoot}/`) ||
      resolvedTarget.startsWith(`${resolvedRoot}\\`)
    );
  }

  private isLocalSpec(spec: string): boolean {
    return (
      spec.startsWith("file:") ||
      spec.startsWith(".") ||
      spec.startsWith("/") ||
      /^[a-zA-Z]:[\\/]/.test(spec)
    );
  }

  private packageNameOfSpec(spec: string): string {
    const cleaned = spec.startsWith("file:") ? spec.slice(5) : spec;
    if (this.isLocalSpec(spec)) {
      throw new PluginLoadError(
        `"${cleaned}" is a local path; its package name is read from package.json`
      );
    }
    const separator = cleaned.indexOf("@", 1);
    const name = separator > 0 ? cleaned.slice(0, separator) : cleaned;
    validatePluginPackageName(name);
    const version = separator > 0 ? cleaned.slice(separator + 1) : undefined;
    const versionHasControl = (value: string): boolean =>
      [...value].some((character) => character.charCodeAt(0) < 0x20);
    if (
      version !== undefined &&
      (!version ||
        version.startsWith("-") ||
        /\s/.test(version) ||
        versionHasControl(version))
    ) {
      throw new PluginLoadError(
        `Plugin spec "${cleaned}" has an invalid version or dist-tag`
      );
    }
    return name;
  }

  /**
   * @description Stage, validate, and atomically place one plugin package
   * @summary The package name and target path are validated before any copy or
   * fetch happens: local sources are read and name-checked first, remote specs
   * have their package name parsed and validated, and the resolved target must
   * stay inside the install root. The staged package's declared name must match
   * the validated install name before it replaces the target.
   * @param {string} spec - npm spec or local directory.
   * @param {string} root - the install root.
   * @param {boolean} replace - whether an existing target may be replaced.
   * @param {PluginInstallOptions} options - registry and root overrides.
   * @param {object} log - scoped logger.
   * @return {Promise<InstalledPlugin>} the validated installed plugin.
   * @throws {PluginLoadError} on an invalid name, target, or manifest.
   */
  private async installPackage(
    spec: string,
    root: string,
    replace: boolean,
    options: PluginInstallOptions,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<InstalledPlugin> {
    if (!spec || typeof spec !== "string") {
      throw new PluginLoadError("A plugin install spec is required");
    }
    if (spec.startsWith("-")) {
      throw new PluginLoadError(
        `Plugin spec "${spec}" is not allowed: option-like specs are rejected`
      );
    }
    await mkdir(root, { recursive: true });
    const staging = await mkdtemp(join(root, ".staging-"));
    let staged: string | undefined;
    try {
      let name: string;
      let localSource: string | undefined;
      if (this.isLocalSpec(spec)) {
        localSource = resolve(spec.replace(/^file:/, ""));
        const candidate = await this.readPackage(localSource, "source", log);
        if (!candidate) {
          throw new PluginLoadError(
            `Local plugin source "${localSource}" has no ${MANIFEST_FIELD} manifest`
          );
        }
        name = validatePluginPackageName(candidate.name);
        staged = join(staging, "package");
      } else {
        name = validatePluginPackageName(this.packageNameOfSpec(spec));
        staged = join(staging, "node_modules", ...name.split("/"));
      }
      const target = join(root, ...name.split("/"));
      if (!isInsideRoot(root, target)) {
        throw new PluginLoadError(
          `Plugin "${name}" resolves outside the install root "${root}"`
        );
      }
      await mkdir(dirname(target), { recursive: true });
      const targetExists = await this.exists(target);
      if (targetExists && !replace) {
        throw new PluginLoadError(
          `Plugin "${name}" is already installed at "${target}"; use update(...) instead`
        );
      }
      if (localSource) {
        await cp(localSource, staged, { recursive: true, dereference: true });
      } else {
        await this.runNpmInstall(spec, staging, options, log);
      }
      const stagedPlugin = await this.readPackage(staged, "npm", log);
      if (!stagedPlugin) {
        throw new PluginLoadError(
          `Package "${spec}" does not declare a valid ${MANIFEST_FIELD} manifest`
        );
      }
      const installedName = validatePluginPackageName(stagedPlugin.name);
      if (installedName !== name) {
        throw new PluginLoadError(
          `Package name "${installedName}" does not match the validated install name "${name}"`
        );
      }
      const backup = targetExists
        ? `${target}.bak-${randomUUID()}`
        : undefined;
      let moved = false;
      try {
        if (backup) await rename(target, backup);
        await rename(staged, target);
        moved = true;
        const installed = await this.readPackage(target, "npm", log);
        if (!installed) {
          throw new PluginLoadError(
            `Installed package "${stagedPlugin.name}" failed manifest re-validation`
          );
        }
        if (backup) await rm(backup, { recursive: true, force: true });
        log.info(`Placed plugin package "${installed.name}"`, {
          directory: installed.directory,
        });
        return installed;
      } catch (error: unknown) {
        if (moved) {
          await rm(target, { recursive: true, force: true }).catch(
            () => undefined
          );
        }
        if (backup) {
          await rename(backup, target).catch(() => undefined);
        }
        throw error;
      }
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(
        () => undefined
      );
    }
  }

  private async runNpmInstall(
    spec: string,
    staging: string,
    options: PluginInstallOptions,
    log: {
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    const registries = [
      ...(options.registry ? [options.registry] : []),
      ...(this.config.registries ?? []),
    ]
      .filter(Boolean)
      .map((registry) => validateRegistryUrl(registry));
    const attempts = registries.length ? registries : [undefined];
    let lastError: unknown;
    for (const registry of attempts) {
      const args = [
        "install",
        "--prefix",
        staging,
        "--no-save",
        "--no-audit",
        "--no-fund",
        "--ignore-scripts",
        ...(registry ? ["--registry", registry] : []),
        spec,
      ];
      log.debug(`Installing plugin spec "${spec}"`, {
        registry: registry ? redactRegistryUrl(registry) : "default",
      });
      try {
        await execFileAsync("npm", args, {
          cwd: staging,
          timeout: DEFAULT_PLUGIN_INSTALL_TIMEOUT_MS,
          maxBuffer: 4 * 1024 * 1024,
          env: {
            ...process.env,
            npm_config_yes: "true",
          },
        });
        return;
      } catch (error: unknown) {
        lastError = error;
      }
    }
    const detail = redactCredentials(
      lastError instanceof Error ? lastError.message : String(lastError)
    );
    throw new PluginLoadError(
      `Failed to install plugin "${spec}": ${detail}`
    );
  }

  private async exists(path: string): Promise<boolean> {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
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

  private unwindAlways(
    entry: LoadedPlugin,
    log: { error: (message: string, error: unknown) => void }
  ): void {
    while (entry.alwaysDisposers.length) {
      const dispose = entry.alwaysDisposers.pop()!;
      try {
        dispose();
      } catch (error) {
        log.error(
          `Failed to unwind an always effect of plugin "${entry.plugin.name}"`,
          asHarnessError(
            error,
            `Failed to unwind an always effect of plugin "${entry.plugin.name}"`,
            "PluginUnloadError"
          )
        );
      }
    }
    entry.alwaysRegistered = false;
  }

  private toStatus(entry: LoadedPlugin): PluginStatus {
    return {
      name: entry.plugin.name,
      id: entry.plugin.manifest.id ?? entry.plugin.name,
      version: entry.plugin.version,
      directory: entry.plugin.directory,
      bundles: entry.bundles.length
        ? entry.bundles.map((resolved) => resolved.bundle.name)
        : [...entry.plugin.manifest.bundles],
      enabled: entry.enabled,
      trustModel: PLUGIN_TRUST_MODEL,
      ...(entry.plugin.loadingMode
        ? { loadingMode: entry.plugin.loadingMode }
        : {}),
      ...(entry.error ? { error: entry.error } : {}),
    };
  }

  private async scanRoot(
    rawRoot: string,
    loadingMode: PluginLoadingMode,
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
    const plugins: InstalledPlugin[] = [];
    for (const directory of [...new Set(directories)]) {
      const plugin = await this.readPackage(directory, loadingMode, log);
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

  private async pathExists(path: string): Promise<boolean> {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  }

  private async readPackage(
    directory: string,
    loadingMode: PluginLoadingMode,
    log: { debug: (message: string, meta?: any) => void }
  ): Promise<InstalledPlugin | undefined> {
    let manifest: HarnessPluginPackageManifest;
    try {
      manifest = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8")
      ) as HarnessPluginPackageManifest;
    } catch {
      return undefined;
    }
    const plugin = manifest?.decaf?.plugin;
    if (!plugin) return undefined;
    const raw = manifest as Record<string, any>;
    const name = typeof raw.name === "string" ? raw.name : directory;
    const declaredBundles = (plugin as Record<string, any>).bundles;
    const bundles =
      Array.isArray(declaredBundles) &&
      declaredBundles.every((entry) => typeof entry === "string")
        ? [...declaredBundles]
        : [];
    const apiVersion =
      typeof (plugin as Record<string, any>).apiVersion === "number" &&
      Number.isInteger((plugin as Record<string, any>).apiVersion)
        ? (plugin as Record<string, any>).apiVersion
        : undefined;
    const id =
      typeof (plugin as Record<string, any>).id === "string" &&
      (plugin as Record<string, any>).id.trim().length
        ? (plugin as Record<string, any>).id.trim()
        : undefined;
    const capabilities = Array.isArray((plugin as Record<string, any>).capabilities)
      ? ((plugin as Record<string, any>).capabilities as unknown[]).filter(
          (entry): entry is string => typeof entry === "string"
        )
      : undefined;
    const dependsOn = isStringRecord(
      (plugin as Record<string, any>).dependsOn
    )
      ? { ...((plugin as Record<string, any>).dependsOn as Record<string, string>) }
      : undefined;
    let entry =
      typeof (plugin as Record<string, any>).entry === "string"
        ? ((plugin as Record<string, any>).entry as string)
        : undefined;
    if (!bundles.length) {
      if (apiVersion === undefined || !id) {
        log.debug(
          `${MANIFEST_FIELD} on "${name}" has no bundle list or v2 manifest; skipping`
        );
        return undefined;
      }
      entry = entry ?? packageEntryModule(raw);
      if (!entry) {
        log.debug(`${MANIFEST_FIELD} on "${name}" has no scannable entry; skipping`);
        return undefined;
      }
    }
    log.debug(`Discovered harness plugin "${name}"`, { loadingMode });
    return {
      name,
      version: typeof raw.version === "string" ? raw.version : "0.0.0",
      directory,
      loadingMode,
      manifest: {
        bundles,
        ...(apiVersion !== undefined ? { apiVersion } : {}),
        ...(id ? { id } : {}),
        ...(capabilities ? { capabilities } : {}),
        ...(dependsOn ? { dependsOn } : {}),
        ...(entry ? { entry } : {}),
      },
    };
  }

  private entryModules(plugin: InstalledPlugin): string[] {
    if (plugin.manifest.bundles.length) return [...plugin.manifest.bundles];
    return plugin.manifest.entry ? [plugin.manifest.entry] : [];
  }

  // Node keys its ESM cache by the full module URL and its CJS cache by the
  // resolved filename. An in-place update reinstalls to the same path, so
  // importing the bare path would return the previously cached namespace.
  // A `?v=` query cannot bust the cache here: the ts-jest CommonJS loader
  // resolves the specifier as a filesystem path, so the query becomes part of
  // the filename and the read fails with ENOENT. Instead, copy the entry to a
  // uniquely named sibling file (same directory, so relative imports still
  // resolve) and import that real path. The copy is keyed by the package
  // version plus the entry file's identity, so changed bundle code loads on
  // update while an unchanged plugin keeps its cached module.
  private async cacheBustedModuleSpecifier(
    resolved: string,
    version: string,
    require: ReturnType<typeof createRequire>
  ): Promise<string> {
    let stamp: string;
    try {
      const info = await stat(resolved);
      stamp = `${info.mtimeMs}-${info.size}`;
    } catch {
      stamp = `${Date.now()}-${randomUUID()}`;
    }
    const key = `${version}:${stamp}`;
    const cached = this.moduleCacheFiles.get(resolved);
    if (cached && cached.key === key) {
      // The staged copy can disappear without the key changing (for example a
      // remove followed by a same-version reinstall deletes the plugin
      // directory). Re-stage rather than return a path that no longer exists.
      try {
        await stat(cached.path);
        return pathToFileURL(cached.path).href;
      } catch {
        this.moduleCacheFiles.delete(resolved);
      }
    }
    let uniquePath: string;
    try {
      uniquePath = await this.copyEntryForCacheBust(resolved, key);
    } catch (error) {
      throw new PluginLoadError(
        `Failed to stage cache-busted module for "${resolved}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    this.moduleCacheFiles.set(resolved, { key, path: uniquePath });
    delete require.cache[resolved];
    if (cached) delete require.cache[cached.path];
    if (cached?.path && cached.path !== uniquePath) {
      await rm(cached.path, { force: true }).catch(() => undefined);
    }
    return pathToFileURL(uniquePath).href;
  }

  private async copyEntryForCacheBust(
    resolved: string,
    key: string
  ): Promise<string> {
    const directory = dirname(resolved);
    const extension = extname(resolved);
    const stem = extension
      ? basename(resolved, extension)
      : basename(resolved);
    const digest = createHash("sha256")
      .update(key)
      .digest("hex")
      .slice(0, 16);
    const uniquePath = join(
      directory,
      `.${stem}.harness-${digest}${extension}`
    );
    await copyFile(resolved, uniquePath);
    return uniquePath;
  }

  private async ensureResolved(
    entry: LoadedPlugin,
    log: { info: (message: string) => void; debug: (message: string, meta?: any) => void }
  ): Promise<void> {
    if (
      entry.bundles.length === 0 &&
      entry.contributions.length === 0 &&
      entry.definitions.length === 0 &&
      entry.llmProviders.length === 0
    ) {
      const resolved = await this.resolveModules(entry.plugin, log);
      entry.bundles = resolved.bundles;
      entry.contributions = resolved.contributions;
      entry.definitions = resolved.definitions;
      entry.llmProviders = resolved.llmProviders;
    }
  }

  private async registerAlways(
    entry: LoadedPlugin,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
      warn: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    if (entry.alwaysRegistered) return;
    await this.ensureResolved(entry, log);
    const factory = this.contextFactory;
    if (!factory) {
      throw new PluginLoadError(
        "The plugin loader has no bundle context factory"
      );
    }
    const pending: Array<() => void> = [];
    const collect = (disposer: () => void) => {
      pending.push(disposer);
      entry.alwaysDisposers.push(disposer);
    };
    const fullContext = { ...factory(entry.plugin), effect: collect };
    const capabilities = capabilitiesForManifest(entry.plugin.manifest);
    const context = capabilities
      ? restrictBundleContext(fullContext, capabilities)
      : fullContext;
    try {
      for (const resolved of entry.bundles) {
        const bundle = resolved.bundle as HarnessBundle & {
          registerAlways?: (ctx: BundleContext) => void | Promise<void>;
        };
        if (typeof bundle.registerAlways === "function") {
          await bundle.registerAlways(context);
        }
      }
      entry.alwaysRegistered = true;
    } catch (error) {
      while (pending.length) {
        const dispose = pending.pop()!;
        const index = entry.alwaysDisposers.lastIndexOf(dispose);
        if (index >= 0) entry.alwaysDisposers.splice(index, 1);
        try {
          dispose();
        } catch {
          // Best-effort cleanup of the failed always registration.
        }
      }
      const detail = error instanceof Error ? error.message : String(error);
      const failure = asHarnessError(
        error,
        `Failed to register always effects for plugin "${entry.plugin.name}"`,
        "PluginLoadError"
      );
      throw failure instanceof PluginLoadError
        ? failure
        : new PluginLoadError(
            `Failed to register always effects for plugin "${entry.plugin.name}": ${detail}`
          );
    }
  }

  private async registerAlwaysBestEffort(
    entry: LoadedPlugin,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
      warn: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    try {
      await this.registerAlways(entry, log);
    } catch (error) {
      log.warn(
        `Skipping always registration for disabled plugin "${entry.plugin.name}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  private async resolveModules(
    plugin: InstalledPlugin,
    log: { info: (message: string) => void; debug: (message: string, meta?: any) => void }
  ): Promise<ResolvedModules> {
    const require = createRequire(join(plugin.directory, "package.json"));
    const bundles: ResolvedBundle[] = [];
    const contributions: PluginContribution[] = [];
    const definitions: PluginDefinition[] = [];
    const llmProviders: LlmProviderContribution[] = [];
    const modules = this.entryModules(plugin);
    if (modules.length === 0) {
      throw new PluginLoadError(
        `Plugin "${plugin.name}" declares neither a bundle entrypoint nor a scannable entry module`
      );
    }
    const commonJsHost = isCommonJsHost();
    for (const entry of modules) {
      let resolved: string;
      try {
        resolved = require.resolve(entry);
      } catch (error) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" entry "${entry}" cannot be resolved: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      const cjsEntry = commonJsHost
        ? resolveCommonJsPluginEntry(resolved, require)
        : undefined;
      let namespace: Readonly<Record<string, unknown>>;
      try {
        namespace = cjsEntry
          ? requirePluginModule(cjsEntry, require)
          : await this.loader.loadModule(
              await this.cacheBustedModuleSpecifier(
                resolved,
                plugin.version,
                require
              )
            );
      } catch (error) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" entry "${entry}" failed to import: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      for (const bundle of collectPluginBundles(namespace)) {
        bundles.push({ plugin, bundle });
        log.info(
          `Resolved bundle "${bundle.name}" from plugin "${plugin.name}"`
        );
      }
      contributions.push(...collectModuleContributions(namespace));
      definitions.push(...collectPluginDefinitions(namespace));
      llmProviders.push(...collectModuleLlmProviders(namespace));
    }
    const uniqueContributions = new Map<string, PluginContribution>();
    for (const contribution of contributions) {
      uniqueContributions.set(
        `${contribution.kind}:${contribution.id}`,
        contribution
      );
    }
    const uniqueLlmProviders = new Map<string, LlmProviderContribution>();
    for (const contribution of llmProviders) {
      uniqueLlmProviders.set(contribution.id, contribution);
    }
    const result: ResolvedModules = {
      bundles,
      contributions: [...uniqueContributions.values()],
      definitions,
      llmProviders: [...uniqueLlmProviders.values()],
    };
    if (
      result.bundles.length === 0 &&
      result.contributions.length === 0 &&
      result.definitions.length === 0 &&
      result.llmProviders.length === 0
    ) {
      throw new PluginLoadError(
        `Plugin "${plugin.name}" does not export a HarnessBundle, a plugin definition, or decorated contributions`
      );
    }
    return result;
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
