import { Injectable, InjectionToken, inject } from '@angular/core';
import type { GenuiEngineJob } from '../../shared/engines';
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

/** The drawing asset route has no file yet: the engine installer may still prepare it. */
class MissingEngineAssetError extends Error {}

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
 * callers share the same load. A missing asset asks the same-origin drawing route
 * to prepare that one engine and is retried as soon as it is ready; an engine
 * already served by an installed extra or the package folder is used as is,
 * with no download.
 * @class GenuiAssetLoaderService
 * @example
 * ```ts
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
   * the configured asset route. When that route has no file yet, the same route
   * prepares the single engine (through the plugin's download) and the load is
   * retried; an offline failure rejects so the drawing keeps its fallback and a
   * later call can try again. The result is cached per engine and URL, and the
   * first explicit URL wins for a given engine; a failed load is dropped so a
   * later call can try again.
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
    const promise = this.resolve(engine, url);
    LOADED.set(key, promise);
    promise.catch(() => {
      if (LOADED.get(key) === promise) LOADED.delete(key);
    });
    return promise;
  }

  private async resolve(engine: GenuiEngine, url?: string): Promise<unknown> {
    if (typeof document === 'undefined') {
      throw new Error('GenUI engines require a browser document');
    }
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
    if (target !== undefined) {
      try {
        await this.injectScript(ENGINES[engine], target);
      } finally {
        if (owned && typeof URL.revokeObjectURL === 'function') {
          try {
            URL.revokeObjectURL(target);
          } catch {
            // Already revoked.
          }
        }
      }
      return this.globalOf(engine);
    }
    try {
      return await this.loadFromRoute(engine);
    } catch (error) {
      if (!(error instanceof MissingEngineAssetError)) throw error;
    }
    await this.ensure(engine);
    return this.loadFromRoute(engine);
  }

  private assetUrl(file: string): string {
    const revision = this.config.assetRevision;
    return `${this.config.assetBaseUrl}/${file}${
      revision === undefined ? '' : `?rev=${encodeURIComponent(revision)}`
    }`;
  }

  private tokenHeaders(accept: string): Record<string, string> {
    const token = this.config.apiToken?.();
    return {
      Accept: accept,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }

  /**
   * Reads the configured drawing asset route. Fetching instead of a bare
   * `<script src>` lets a remote page present the same bearer token the drawing
   * route already requires, and tells a missing file (404) apart from a real
   * failure so only the missing engine is requested from the installer.
   */
  private async loadFromRoute(engine: GenuiEngine): Promise<unknown> {
    const descriptor = ENGINES[engine];
    let response: Response;
    try {
      response = await fetch(this.assetUrl(descriptor.file), {
        headers: this.tokenHeaders('text/javascript'),
      });
    } catch {
      throw new Error(`Failed to load GenUI asset '${descriptor.file}'`);
    }
    if (response.status === 404) {
      throw new MissingEngineAssetError(`GenUI asset '${descriptor.file}' is not installed`);
    }
    if (!response.ok) {
      throw new Error(`Failed to load GenUI asset '${descriptor.file}' (${response.status})`);
    }
    const source = await response.text();
    const blobUrl =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
        : undefined;
    try {
      await this.injectScript(descriptor, blobUrl ?? this.assetUrl(descriptor.file));
      return this.globalOf(engine);
    } finally {
      if (blobUrl !== undefined && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Already revoked.
        }
      }
    }
  }

  /**
   * Asks the drawing route's plugin surface to prepare this one engine. The
   * server answers when the shared install ends; only `ready` allows the retry.
   */
  private async ensure(engine: GenuiEngine): Promise<void> {
    const url = `${this.config.assetBaseUrl.replace(/\/+$/, '')}/${engine}/ensure`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: this.tokenHeaders('application/json'),
      });
    } catch {
      throw new Error(`The GenUI engine '${engine}' could not be prepared`);
    }
    const body = (await response.json().catch(() => undefined)) as GenuiEngineJob | undefined;
    if (!response.ok) {
      throw new Error(
        `The GenUI engine '${engine}' could not be prepared (${response.status})`
      );
    }
    if (body?.state !== 'ready') {
      throw new Error(
        `The GenUI engine '${engine}' could not be prepared${body?.code ? `: ${body.code}` : ''}`
      );
    }
  }

  private globalOf(engine: GenuiEngine): unknown {
    const global = (globalThis as Record<string, unknown>)[ENGINES[engine].global];
    if (global === undefined) {
      if (typeof document !== 'undefined') {
        document.getElementById(`genui-engine-${ENGINES[engine].file}`)?.remove();
      }
      throw new Error(`GenUI engine '${engine}' did not register a global`);
    }
    return global;
  }

  /**
   * @description Inject the stylesheet of an engine served from the asset route
   * @summary Injects the link once; resolves when it loads or fails, so a missing engine never
   * blocks the map. A failed link is removed so a later attempt after installing the engine can
   * fetch the stylesheet. The stylesheet comes with the installed engine, never from a CDN.
   * @param {string} file - flat stylesheet name, for example `maplibre.css`.
   * @returns {Promise<void>} resolves once the link settled or was already present.
   */
  style(file: string): Promise<void> {
    if (typeof document === "undefined") return Promise.resolve();
    const id = `genui-engine-style-${file}`;
    if (document.getElementById(id) !== null) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = `${this.config.assetBaseUrl}/${file}`;
      const revision = this.config.assetRevision;
      if (revision !== undefined) link.href += `?rev=${encodeURIComponent(revision)}`;
      link.onload = () => resolve();
      link.onerror = () => {
        link.remove();
        resolve();
      };
      document.head.appendChild(link);
    });
  }

  private injectScript(descriptor: EngineDescriptor, url: string): Promise<void> {
    if (typeof document === 'undefined') {
      return Promise.reject(new Error('GenUI engines require a browser document'));
    }
    const id = `genui-engine-${descriptor.file}`;
    const found = document.getElementById(id);
    if (found !== null) {
      if ((globalThis as Record<string, unknown>)[descriptor.global] !== undefined) {
        return Promise.resolve();
      }
      // A tag without its global never ran, or still runs for another caller: load it again.
      found.remove();
    }
    return new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.id = id;
      script.async = true;
      script.src = url;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error(`Failed to load GenUI asset '${descriptor.file}'`));
      };
      document.head.appendChild(script);
    });
  }
}
