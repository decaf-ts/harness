import { Injectable } from "@angular/core";
import { resolveHarnessApiBase } from "../services/harness-api.client";

const ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const ROOT_PATTERN = /^([a-zA-Z][\w-]*):(.+)$/;

const ROOT_PATHS: Record<string, string> = {
  shared: "shared",
  ui: "ui",
  backend: "backend",
  server: "backend",
  client: "ui",
  assets: "assets",
  asset: "assets",
  theme: "theme",
  locale: "locale",
  locales: "locale",
};

/**
 * @description Resolves plugin asset references to browser URLs.
 * @summary Plugin contribution metadata carries asset references relative to
 * the plugin package (`./theme/dark.css`, `shared:models/view.json`,
 * `assets:logo.svg`). The resolver keeps those references environment-aware:
 * module-relative when `HARNESS_PLUGIN_ASSET_BASE`/`HARNESS_PLUGIN_UI_BASE` is
 * set, otherwise the harness API base, with the convention
 * `/plugins/<pluginId>/<root>/<path>`; absolute and root-relative URLs pass
 * through unchanged so build-time contributions can serve their own assets.
 * @class PluginAssetResolver
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class PluginAssetResolver {
  resolve(reference: string, pluginId?: string, revision = 0): string {
    const value = typeof reference === "string" ? reference.trim() : "";
    if (!value) return value;

    const root = ROOT_PATTERN.exec(value);
    if (root && ROOT_PATHS[root[1].toLowerCase()]) {
      const path = `${ROOT_PATHS[root[1].toLowerCase()]}/${root[2]}`.replace(
        /^\.\//,
        "",
      );
      return pluginId
        ? withRevision(`${this.pluginBase(pluginId)}/${path}`, revision)
        : withRevision(path, revision);
    }

    if (ABSOLUTE_URL.test(value)) return value;
    if (value.startsWith("/")) return withRevision(value, revision);

    const path = value.replace(/^\.\//, "");

    if (pluginId) {
      return withRevision(`${this.pluginBase(pluginId)}/${path}`, revision);
    }
    return withRevision(path, revision);
  }

  pluginBase(pluginId: string): string {
    const base = this.configuredBase().replace(/\/+$/, "");
    return `${base}/plugins/${encodeURIComponent(pluginId)}`;
  }

  /**
   * @description The configured base for plugin client and asset URLs.
   * @return {string} the base URL without a trailing slash.
   * @method
   */
  configuredBase(): string {
    const scope = globalThis as unknown as Record<string, unknown>;
    for (const key of ["HARNESS_PLUGIN_ASSET_BASE", "HARNESS_PLUGIN_UI_BASE"]) {
      const configured = scope[key];
      if (typeof configured === "string" && configured.length > 0) {
        return configured.replace(/\/+$/, "");
      }
    }
    return resolveHarnessApiBase().replace(/\/+$/, "");
  }

  /**
   * @description Selects the locale files that apply to one language.
   * @summary A reference may hold a `{lang}`/`:lang` placeholder, be
   * language-suffixed (`./locale/pt.json`), or be language-neutral and carry a
   * language map. The first two resolve to one file; the last resolves to a
   * file whose body is inspected by the caller.
   * @param {string} reference - the contribution asset reference.
   * @param {string} language - the active language code.
   * @param {string} [pluginId] - the contributing plugin id.
   * @param {number} [revision=0] - the catalog revision.
   * @return {{ url: string; mode: "single" | "map" } | undefined} the resolved file.
   * @method
   */
  resolveLocaleFile(
    reference: string,
    language: string,
    pluginId?: string,
    revision = 0,
  ): { url: string; mode: "single" | "map" } | undefined {
    const value = typeof reference === "string" ? reference.trim() : "";
    if (!value) return undefined;
    const placeholder = /\{lang\}|:lang/i;
    if (placeholder.test(value)) {
      return {
        url: this.resolve(value.replace(/\{lang\}|:lang/gi, language), pluginId, revision),
        mode: "single",
      };
    }
    const path = value.split(/[?#]/)[0];
    const base = path.split("/").pop() ?? "";
    const match = /^([a-z]{2,3}(?:-[a-zA-Z]{2,4})?)\.json$/.exec(base);
    if (match) {
      return matchesLanguage(match[1], language)
        ? { url: this.resolve(value, pluginId, revision), mode: "single" }
        : undefined;
    }
    return { url: this.resolve(value, pluginId, revision), mode: "map" };
  }
}

function withRevision(url: string, revision: number): string {
  if (!revision || /[?&]rev=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}rev=${revision}`;
}

function matchesLanguage(candidate: string, language: string): boolean {
  const normalize = (value: string) =>
    value.toLowerCase().replace(/_/g, "-").split("-")[0];
  return normalize(candidate) === normalize(language ?? "");
}
