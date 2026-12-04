import { Injectable } from "@angular/core";
import { resolveHarnessApiBase } from "../services/harness-api.client";

const ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const ROOT_PATTERN = /^([a-zA-Z][\w-]*):(.+)$/;
const STYLESHEET_SCHEMES = new Set(["http:", "https:"]);

/**
 * @description Detects URL characters that can confuse the URL parser.
 * @summary Rejects backslashes and ASCII control characters (`0x00`-`0x1f`
 * and `0x7f`) before a reference is resolved, so a crafted stylesheet
 * reference cannot smuggle a different authority or scheme past
 * {@link resolveStylesheet}.
 * @param {string} value Candidate URL or reference.
 * @returns {boolean} `true` when the value contains a backslash or control character.
 * @function containsUnsafeUrlCharacters
 */
function containsUnsafeUrlCharacters(value: string): boolean {
  if (value.includes("\\")) return true;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * @description Extracts the origin of an absolute URL.
 * @summary Returns `undefined` for strings the URL parser rejects, so callers
 * can treat a malformed reference as not allowed.
 * @param {string} url Candidate absolute URL.
 * @returns {string | undefined} The URL origin, or `undefined` when invalid.
 * @function originOf
 */
function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/**
 * @description Reads extra stylesheet origins from the host global.
 * @summary Parses the comma-separated `HARNESS_PLUGIN_STYLESHEET_ORIGINS`
 * global into valid origins, dropping empty or malformed entries.
 * @returns {string[]} The configured origins, or an empty array when unset.
 * @function configuredStylesheetOrigins
 */
function configuredStylesheetOrigins(): string[] {
  const scope = globalThis as unknown as Record<string, unknown>;
  const raw = scope["HARNESS_PLUGIN_STYLESHEET_ORIGINS"];
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((entry) => originOf(entry.trim()))
    .filter((origin): origin is string => Boolean(origin));
}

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

  /**
   * @description Resolves a theme stylesheet reference with a scheme and
   * same-origin allowlist.
   * @summary Theme stylesheets are attached to the host document, so a remote
   * or `data:`/`javascript:` reference can leak or restyle the page. Every
   * resolved reference is parsed against a valid base (the configured base,
   * else the document location), must be an `http:`/`https:` URL, and must
   * match an allowlisted origin: the harness origin, the current document
   * origin, or an entry in the optional `HARNESS_PLUGIN_STYLESHEET_ORIGINS`
   * global (comma-separated). There is no raw root-relative short-circuit;
   * a root-relative reference is allowed only after it resolves to an
   * allowlisted origin. References containing a backslash or ASCII control
   * characters are rejected before parsing. Anything else resolves to an
   * empty string so the caller skips it.
   * @param {string} reference - the contribution stylesheet reference.
   * @param {string} [pluginId] - the contributing plugin id.
   * @param {number} [revision=0] - the catalog revision.
   * @return {string} the safe URL, or an empty string when it is not allowed.
   * @method
   */
  resolveStylesheet(
    reference: string,
    pluginId?: string,
    revision = 0,
  ): string {
    const resolved = this.resolve(reference, pluginId, revision);
    if (!resolved) return resolved;
    if (containsUnsafeUrlCharacters(resolved)) return "";
    const base = this.configuredBase();
    const locationHref = (
      globalThis as unknown as { location?: { href?: string } }
    ).location?.href;
    const baseHref = originOf(base)
      ? base
      : typeof locationHref === "string" && originOf(locationHref)
        ? locationHref
        : undefined;
    let parsed: URL;
    try {
      parsed = new URL(resolved, baseHref);
    } catch {
      return "";
    }
    if (!STYLESHEET_SCHEMES.has(parsed.protocol)) return "";
    return this.stylesheetOrigins().has(parsed.origin) ? resolved : "";
  }

  /**
   * @description Collects the origins a plugin stylesheet may load from.
   * @summary Combines the harness base origin, the current document origin, and
   * any `HARNESS_PLUGIN_STYLESHEET_ORIGINS` entries so {@link resolveStylesheet}
   * can compare them against a resolved URL.
   * @returns {Set<string>} The allowed stylesheet origins.
   * @method
   */
  private stylesheetOrigins(): Set<string> {
    const origins = new Set<string>();
    const baseOrigin = originOf(this.configuredBase());
    if (baseOrigin) origins.add(baseOrigin);
    const locationOrigin = (
      globalThis as unknown as { location?: { origin?: string } }
    ).location?.origin;
    if (locationOrigin) origins.add(locationOrigin);
    for (const origin of configuredStylesheetOrigins()) origins.add(origin);
    return origins;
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
   * @return {object} the resolved file.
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
