/**
 * @module app/pages/settings2/plugin-module-loader
 * @description Minimal plugin UI module loader ported from the old client.
 * @summary Loads `/plugins/:id/ui/index.js` through the harness API base and resolves the
 * contribution's `component` class by name. A small static fallback registry keeps built-in
 * plugin models available when the served module cannot be imported by the browser.
 */
import type { Constructor } from '@decaf-ts/decoration';
import { HarnessError } from '@decaf-ts/harness/shared';
import { FilesSettings } from '@decaf-ts/harness-files/ui';
import type { HarnessApiClient } from '../../services/harness-api.client';

/** A plugin client entry module: decorated classes exported by name. */
export type PluginUiModule = Record<string, unknown>;

/** A dynamically loadable Angular or decaf model constructor. */
export type PluginClass = Constructor<unknown>;

/** Static fallback registry keyed by contribution `component` name. */
const STATIC_PLUGIN_CLASSES: Record<string, PluginClass> = {
  FilesSettings: FilesSettings as unknown as PluginClass,
};

interface LoadedModule {
  readonly module: PluginUiModule;
  readonly revision: number;
}

interface ModuleFailure {
  readonly revision: number;
  readonly error: Error;
}

/**
 * @description Loads plugin client entry modules for the settings2 page.
 * @class Settings2PluginModuleLoader
 * @memberOf module:app/pages/settings2/plugin-module-loader
 */
export class Settings2PluginModuleLoader {
  private readonly modules = new Map<string, LoadedModule>();
  private readonly failures = new Map<string, ModuleFailure>();
  private readonly inFlight = new Map<string, Promise<PluginUiModule | undefined>>();

  constructor(private readonly api: HarnessApiClient) {}

  /**
   * @description Builds the module URL for a plugin.
   * @param {string} pluginId - Plugin manifest id.
   * @param {number} [revision=0] - Catalog revision used as cache busting.
   * @returns {string} Module URL.
   */
  moduleUrl(pluginId: string, revision = 0): string {
    const scope = globalThis as unknown as Record<string, unknown>;
    const configured = scope['HARNESS_PLUGIN_UI_BASE'];
    const base = typeof configured === 'string' && configured.length > 0 ? configured : this.api.baseUrl;
    const root = base.replace(/\/+$/, '');
    return `${root}/plugins/${encodeURIComponent(pluginId)}/ui/index.js?rev=${revision}`;
  }

  /**
   * @description Loads and caches a plugin module by id and catalog revision.
   * @param {string} pluginId - Plugin manifest id.
   * @param {number} [revision=0] - Catalog revision.
   * @returns {Promise<PluginUiModule | undefined>} Module namespace, or undefined when the import fails.
   */
  async load(pluginId: string, revision = 0): Promise<PluginUiModule | undefined> {
    const loaded = this.modules.get(pluginId);
    if (loaded && loaded.revision === revision) return loaded.module;

    const failed = this.failures.get(pluginId);
    if (failed && failed.revision === revision) return undefined;

    const pending = this.inFlight.get(pluginId);
    if (pending) return pending;

    const url = this.moduleUrl(pluginId, revision);
    const promise = import(/* @vite-ignore */ url)
      .then((namespace) => {
        const module = namespace as PluginUiModule;
        this.modules.set(pluginId, { module, revision });
        this.failures.delete(pluginId);
        return module;
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.failures.set(pluginId, {
          revision,
          error: new HarnessError(
            `Failed to load plugin UI module "${pluginId}" from ${url}: ${message}`,
            'PluginDynamicImportError',
            502,
          ),
        });
        return undefined;
      })
      .finally(() => {
        this.inFlight.delete(pluginId);
      });

    this.inFlight.set(pluginId, promise);
    return promise;
  }

  /**
   * @description Resolves the contribution class by name from the loaded module or the static fallback.
   * @param {string | undefined} pluginId - Plugin manifest id.
   * @param {string | undefined} name - Component/class name from the contribution.
   * @returns {PluginClass | undefined} Constructor when found.
   */
  resolve(pluginId: string | undefined, name: string | undefined): PluginClass | undefined {
    if (!name) return undefined;
    const module = pluginId ? this.modules.get(pluginId)?.module : undefined;
    const fromModule = module ? resolveFromModule(module, name) : undefined;
    return fromModule ?? STATIC_PLUGIN_CLASSES[name];
  }

  /**
   * @description Reports the last load failure for a plugin.
   * @param {string} pluginId - Plugin manifest id.
   * @returns {Error | undefined} Recorded failure, if any.
   */
  failure(pluginId: string): Error | undefined {
    return this.failures.get(pluginId)?.error;
  }

  /**
   * @description Drops a plugin's cached module and failure state so a retry can reload it.
   * @param {string} pluginId - Plugin manifest id.
   * @returns {void}
   */
  unload(pluginId: string): void {
    this.modules.delete(pluginId);
    this.failures.delete(pluginId);
    this.inFlight.delete(pluginId);
  }
}

/**
 * @description Resolves an exported class by name from a module namespace.
 * @param {PluginUiModule} module - Evaluated module namespace.
 * @param {string} name - Exported class name.
 * @returns {PluginClass | undefined} Constructor when found.
 */
function resolveFromModule(module: PluginUiModule, name: string): PluginClass | undefined {
  const direct = module[name];
  if (typeof direct === 'function') return direct as PluginClass;

  const fallback = module['default'];
  if (fallback && typeof fallback === 'object') {
    const nested = (fallback as Record<string, unknown>)[name];
    if (typeof nested === 'function') return nested as PluginClass;
  }

  const contributions = module['contributions'];
  if (Array.isArray(contributions)) {
    for (const entry of contributions) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as Record<string, unknown>;
      const candidate = record['component'] ?? record['type'];
      if (typeof candidate !== 'function') continue;
      const id = record['id'] ?? record['name'];
      if (!id || id === name || (candidate as { name?: string }).name === name) {
        return candidate as PluginClass;
      }
    }
  }
  return undefined;
}
