import { Injectable, InjectionToken, inject } from '@angular/core';
import { GENUI_CONFIG } from '../helpers/genui.config';

/**
 * @description Lazily loaded rendering engines
 * @typedef {string} GenuiEngine
 * @memberOf module:gen-ui
 */
export type GenuiEngine = 'mermaid' | 'three' | 'maplibre';

interface EngineDescriptor {
  file: string;
  global: string;
}

const ENGINES: Record<GenuiEngine, EngineDescriptor> = {
  mermaid: { file: 'mermaid.js', global: 'mermaid' },
  three: { file: 'three.js', global: 'THREE' },
  maplibre: { file: 'maplibre.js', global: 'maplibregl' },
};

const LOADED = new Map<string, Promise<unknown>>();

/**
 * @description Source of engine scripts outside the GenUI asset route
 * @summary The Files plugin answers its installed extras here, so an engine the
 * application does not ship (Mermaid) comes from the settings download instead
 * of the GenUI asset route. Return `null` to fall back to the configured route.
 * @interface GenuiEngineSource
 * @memberOf module:gen-ui
 */
export interface GenuiEngineSource {
  /**
   * @description Script URL of one engine, when this source has it
   * @param {GenuiEngine} engine - engine to resolve.
   * @returns {Promise<string | null>} the script URL, or `null` to fall back.
   */
  resolve(engine: GenuiEngine): Promise<string | null>;
}

/**
 * @description Optional source of engine scripts (installed extras)
 * @const GENUI_ENGINE_SOURCE
 * @type {InjectionToken<GenuiEngineSource>}
 * @memberOf module:gen-ui
 */
export const GENUI_ENGINE_SOURCE = new InjectionToken<GenuiEngineSource>(
  'GENUI_ENGINE_SOURCE',
  { providedIn: 'root', factory: () => ({ resolve: async () => null }) }
);

/**
 * @description Loads heavy rendering engines on demand from the harness plugin
 * @summary Fetches each engine *asset* (Mermaid, Three.js, MapLibre) as a script.
 * Each engine is fetched once from {@link GenuiConfig.assetBaseUrl} as a script,
 * the promise is cached, and the registered global is returned. Concurrent
 * callers share the same load.
 * @class GenuiAssetLoaderService
 * @example
 * ```typescript
 * const loader = inject(GenuiAssetLoaderService);
 * const three = await loader.load("three");
 * ```
 */
@Injectable({ providedIn: 'root' })
export class GenuiAssetLoaderService {
  private readonly config = inject(GENUI_CONFIG);
  private readonly source = inject(GENUI_ENGINE_SOURCE);

  // Engine assets are fetched from the harness plugin's
  // `GET /genui/assets/:file` route on first need and cached.
  /**
   * @description Load an engine and resolve with its global object
   * @summary Injects the engine script once, then resolves the global it
   * registers. Rejects when no browser document exists, the script fails to
   * load, or the expected global never appears. An explicit `src` URL (for
   * example a CDN build) replaces every other source; without it, an installed
   * extra answered by {@link GENUI_ENGINE_SOURCE} is used when present, else
   * the configured asset route. The result is cached per engine and URL, and
   * the first explicit URL wins for a given engine; a failed load is dropped so
   * a later call can try again.
   * @param {GenuiEngine} engine The engine to load.
   * @param {string} [src] Optional absolute script URL overriding the configured
   * {@link GenuiConfig.assetBaseUrl} route.
   * @returns {Promise<unknown>} The engine's global API object.
   */
  load(engine: GenuiEngine, src?: string): Promise<unknown> {
    const url = src === undefined || src.trim().length === 0 ? undefined : src.trim();
    const key = `${engine}:${url ?? ''}`;
    const existing = LOADED.get(key);
    if (existing !== undefined) return existing;
    const promise = (async () => {
      let target = url;
      let owned = false;
      if (target === undefined) {
        try {
          const resolved = await this.source.resolve(engine);
          if (resolved !== null && resolved.trim().length > 0) {
            target = resolved.trim();
            owned = target.startsWith('blob:');
          }
        } catch {
          // No script from the source: fall back to the configured asset route.
        }
      }
      await this.injectScript(ENGINES[engine], target);
      if (owned && target && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(target);
        } catch {
          // Already revoked.
        }
      }
      const global = (globalThis as Record<string, unknown>)[ENGINES[engine].global];
      if (global === undefined) throw new Error(`GenUI engine '${engine}' did not register a global`);
      return global;
    })();
    LOADED.set(key, promise);
    promise.catch(() => {
      if (LOADED.get(key) === promise) LOADED.delete(key);
    });
    return promise;
  }

  /**
   * @description Inject the stylesheet of an engine served from the asset route
   * @summary Injects the link once; resolves when it loads or fails, so a missing engine never
   * blocks the map. The stylesheet comes with the installed engine, never from a CDN.
   * @param {string} file - flat stylesheet name, for example `maplibre.css`.
   * @returns {Promise<void>} resolves once the link settled or was already present.
   */
  style(file: string): Promise<void> {
    if (typeof document === "undefined") return Promise.resolve();
    const id = `genui-engine-style-${file}`;
    if (document.getElementById(id) !== null) return Promise.resolve();
    const revision = this.config.assetRevision;
    return new Promise<void>((resolve) => {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = `${this.config.assetBaseUrl}/${file}${
        revision === undefined ? "" : `?rev=${encodeURIComponent(revision)}`
      }`;
      link.onload = () => resolve();
      link.onerror = () => resolve();
      document.head.appendChild(link);
    });
  }

  private injectScript(descriptor: EngineDescriptor, url?: string): Promise<void> {
    if (typeof document === 'undefined') {
      return Promise.reject(new Error('GenUI engines require a browser document'));
    }
    const id = url === undefined ? `genui-engine-${descriptor.file}` : `genui-engine-${descriptor.file}-external`;
    const found = document.getElementById(id);
    if (found !== null) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      const revision = this.config.assetRevision;
      script.id = id;
      script.async = true;
      script.src =
        url === undefined
          ? `${this.config.assetBaseUrl}/${descriptor.file}${
              revision === undefined ? '' : `?rev=${encodeURIComponent(revision)}`
            }`
          : url;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load GenUI asset '${descriptor.file}'`));
      document.head.appendChild(script);
    });
  }
}
