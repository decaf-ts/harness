import type { Constructor } from "@decaf-ts/decoration";
import { Injectable, inject } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "@decaf-ts/harness/shared";
import { asError } from "../utils/errors";
import { HarnessApiClient } from "../services/harness-api.client";
import { RuntimeFeaturePanelComponent } from "./runtime-feature-panel.component";

/**
 * @description Built-in component names any runtime plugin may render.
 * @summary A creator-scaffolded plugin is generated after the client build, so
 * it cannot ship its own Angular module. The panel it contributes names one of
 * these host components instead; the host resolves it by name and forwards the
 * panel's `props` as inputs.
 * @const BUILTIN_PLUGIN_COMPONENTS
 * @category Client
 */
const BUILTIN_PLUGIN_COMPONENTS: Record<string, PluginComponentConstructor> = {
  HarnessRuntimeFeaturePanel: RuntimeFeaturePanelComponent,
};

/** A plugin client entry module: decorated classes exported by name. */
export type PluginUiModule = Record<string, unknown>;

/** A dynamically loadable Angular or decaf model constructor. */
export type PluginComponentConstructor = Constructor<unknown>;

interface LoadedModule {
  readonly module: PluginUiModule;
  readonly revision: number;
}

interface ModuleFailure {
  readonly revision: number;
  readonly error: Error;
}

/**
 * @description Loads plugin client entry modules for the contribution plane.
 * @summary Resolves each plugin's client bundle at
 * `/plugins/:id/ui/index.js` (same origin, or `HARNESS_PLUGIN_UI_BASE` when the
 * client is served separately from the API). Dynamic loading is best-effort:
 * a missing server route, blocked CSP, or rejected import is recorded and the
 * outlet falls back to build-time contributions. Modules are keyed by plugin id
 * and catalog revision so a catalog bump retries a previously failed import.
 *
 * Disposal removes the module cache and any listener/timer the loader owns.
 * Native ESM cannot be unloaded from the browser graph, so disposed modules
 * stay evaluated but are no longer resolvable by the registry.
 * @class PluginUiModuleLoader
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class PluginUiModuleLoader {
  private readonly api = inject(HarnessApiClient);
  private readonly log = Logging.for("PluginUiModuleLoader");
  private readonly modules = new Map<string, LoadedModule>();
  private readonly failures = new Map<string, ModuleFailure>();
  private readonly inFlight = new Map<string, Promise<PluginUiModule | undefined>>();
  private readonly staticModules = new Map<string, PluginUiModule>();
  private disposed = false;

  /**
   * @description Whether dynamic plugin module loading is permitted.
   * @summary Returns `false` when the host sets `HARNESS_PLUGIN_UI_DYNAMIC` to
   * `"false"`/`false`, or when a restrictive `script-src` CSP would reject a
   * same-origin module import. This is the fallback signal the registry uses to
   * stay on build-time-only contributions.
   * @return {boolean} `true` when a dynamic import may be attempted.
   * @method
   */
  dynamicLoadingAllowed(): boolean {
    const scope = globalThis as unknown as Record<string, unknown>;
    const flag = scope["HARNESS_PLUGIN_UI_DYNAMIC"];
    if (flag === false || flag === "false") return false;
    const documentRef = (globalThis as unknown as { document?: Document }).document;
    const meta = documentRef?.querySelector?.(
      'meta[http-equiv="Content-Security-Policy" i]',
    ) as HTMLMetaElement | null;
    const policy = meta?.content ?? "";
    if (!policy) return true;
    const scriptSrc = policy
      .split(";")
      .map((directive) => directive.trim())
      .find((directive) => directive.toLowerCase().startsWith("script-src"));
    if (!scriptSrc) return true;
    const allowed = scriptSrc.toLowerCase();
    return (
      allowed.includes("'self'") ||
      allowed.includes("https:") ||
      allowed.includes("http:") ||
      allowed.includes("'unsafe-inline'")
    );
  }

  /**
   * @description Builds the client module URL for a plugin.
   * @summary Uses `HARNESS_PLUGIN_UI_BASE` when set, otherwise the harness API
   * base. The catalog revision is appended as a cache-busting query parameter.
   * @param {string} pluginId - the plugin manifest id.
   * @param {number} [revision=0] - the catalog revision requesting the module.
   * @return {string} the absolute or root-relative module URL.
   * @method
   */
  moduleUrl(pluginId: string, revision = 0): string {
    const scope = globalThis as unknown as Record<string, unknown>;
    const configured = scope["HARNESS_PLUGIN_UI_BASE"];
    const base = typeof configured === "string" && configured.length
      ? configured
      : this.api.baseUrl;
    const root = base.replace(/\/+$/, "");
    return `${root}/plugins/${encodeURIComponent(pluginId)}/ui/index.js?rev=${revision}`;
  }

  /**
   * @description Registers a build-time (statically imported) module.
   * @summary Lets compiled plugins and the sample contribution set resolve
   * component names without a network round-trip.
   * @param {string} pluginId - the plugin id (or sample namespace).
   * @param {PluginUiModule} module - the module namespace with exported classes.
   * @return {function(): void} a disposer that unregisters the static module.
   * @method
   */
  registerStatic(pluginId: string, module: PluginUiModule): () => void {
    this.staticModules.set(pluginId, module);
    return () => {
      if (this.staticModules.get(pluginId) === module) {
        this.staticModules.delete(pluginId);
      }
    };
  }

  /**
   * @description Whether a plugin module import is currently in flight.
   * @param {string} pluginId - the plugin id.
   * @return {boolean} `true` while the dynamic import is pending.
   * @method
   */
  isLoading(pluginId: string): boolean {
    return this.inFlight.has(pluginId);
  }

  /**
   * @description Whether a plugin module is already resolvable.
   * @param {string} pluginId - the plugin id.
   * @return {boolean} `true` for a static, cached, or in-flight module.
   * @method
   */
  has(pluginId: string): boolean {
    return (
      this.staticModules.has(pluginId) ||
      this.modules.has(pluginId) ||
      this.inFlight.has(pluginId)
    );
  }

  /**
   * @description Loads a plugin module, caching by plugin id and revision.
   * @summary Static modules win. Failed imports are cached per revision and
   * retried when the catalog revision changes. The method never rejects; it
   * returns `undefined` so contributions fall back to build-time-only.
   * @param {string} pluginId - the plugin id.
   * @param {number} [revision=0] - the catalog revision requesting the module.
   * @return {Promise<PluginUiModule | undefined>} the module namespace, if any.
   * @method
   */
  async load(
    pluginId: string,
    revision = 0,
  ): Promise<PluginUiModule | undefined> {
    if (this.disposed) return undefined;
    const staticModule = this.staticModules.get(pluginId);
    if (staticModule) return staticModule;

    const loaded = this.modules.get(pluginId);
    if (loaded && loaded.revision === revision) return loaded.module;

    const failed = this.failures.get(pluginId);
    if (failed && failed.revision === revision) return undefined;

    const pending = this.inFlight.get(pluginId);
    if (pending) return pending;

    if (!this.dynamicLoadingAllowed()) {
      this.failures.set(pluginId, {
        revision,
        error: new HarnessError(
          `Dynamic plugin UI loading is blocked by CSP for "${pluginId}"`,
          "PluginDynamicImportBlocked",
          403,
        ),
      });
      return undefined;
    }

    const url = this.moduleUrl(pluginId, revision);
    const promise = import(/* @vite-ignore */ url)
      .then((namespace) => {
        if (this.disposed) return undefined;
        const module = namespace as PluginUiModule;
        this.modules.set(pluginId, { module, revision });
        this.failures.delete(pluginId);
        this.log.debug(`Loaded plugin UI module "${pluginId}" from ${url}`);
        return module;
      })
      .catch((error: unknown) => {
        if (this.disposed) return undefined;
        const mapped = new HarnessError(
          `Failed to load plugin UI module "${pluginId}" from ${url}: ${
            asError(error).message
          }`,
          "PluginDynamicImportError",
          502,
        );
        this.failures.set(pluginId, { revision, error: mapped });
        this.log.warn(mapped.message);
        return undefined;
      })
      .finally(() => {
        this.inFlight.delete(pluginId);
      });

    this.inFlight.set(pluginId, promise);
    return promise;
  }

  /**
   * @description Resolves an exported class by name from a loaded module.
   * @summary Checks the named export, a `default` export object, and a
   * `contributions` array that exposes `{ component | type }` entries.
   * @param {string} pluginId - the plugin id.
   * @param {string} name - the component/class name from the contribution.
   * @return {PluginComponentConstructor | undefined} the constructor, if found.
   * @method
   */
  resolve(
    pluginId: string | undefined,
    name: string | undefined,
  ): PluginComponentConstructor | undefined {
    if (!pluginId || !name) return undefined;
    const module =
      this.staticModules.get(pluginId) ?? this.modules.get(pluginId)?.module;
    if (!module) return BUILTIN_PLUGIN_COMPONENTS[name];
    const direct = module[name];
    if (typeof direct === "function") {
      return direct as PluginComponentConstructor;
    }
    const fallback = module["default"];
    if (fallback && typeof fallback === "object") {
      const nested = (fallback as Record<string, unknown>)[name];
      if (typeof nested === "function") {
        return nested as PluginComponentConstructor;
      }
    }
    const contributions = module["contributions"];
    if (Array.isArray(contributions)) {
      for (const entry of contributions) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as Record<string, unknown>;
        const candidate = record["component"] ?? record["type"];
        if (typeof candidate === "function") {
          const id = record["id"] ?? record["name"];
          if (!id || id === name || candidate.name === name) {
            return candidate as PluginComponentConstructor;
          }
        }
      }
    }
    return BUILTIN_PLUGIN_COMPONENTS[name];
  }

  /**
   * @description Reports the last load failure for a plugin.
   * @param {string} pluginId - the plugin id.
   * @return {Error | undefined} the recorded failure, if any.
   * @method
   */
  failure(pluginId: string): Error | undefined {
    return this.failures.get(pluginId)?.error;
  }

  /**
   * @description Drops a plugin's cached module and failure state.
   * @summary Called by the registry when the plugin's contributions disappear
   * from the catalog (disable/uninstall).
   * @param {string} pluginId - the plugin id.
   * @return {void}
   * @method
   */
  unload(pluginId: string): void {
    this.modules.delete(pluginId);
    this.failures.delete(pluginId);
    this.inFlight.delete(pluginId);
  }

  /**
   * @description Releases every module, failure, and in-flight entry.
   * @summary Dynamic ESM cannot be removed from the browser graph, so this
   * clears resolvability and leaves the evaluated modules inert.
   * @return {void}
   * @method
   */
  dispose(): void {
    this.disposed = true;
    this.modules.clear();
    this.failures.clear();
    this.inFlight.clear();
    this.staticModules.clear();
  }
}
