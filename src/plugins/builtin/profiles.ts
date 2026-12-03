import "reflect-metadata";
import { PluginLoadError } from "../../core/errors.js";
import type { HarnessBundle, HarnessProfile } from "../types.js";
import { baseBundle } from "./base.bundle.js";
import { providerBundle } from "./provider.bundle.js";
import { webAppBundle } from "./web-app.bundle.js";

/**
 * @description Bundles shipped inside the harness package
 * @const BUILTIN_BUNDLES
 * @category Plugins
 */
export const BUILTIN_BUNDLES: Record<string, HarnessBundle> = {
  [baseBundle.name]: baseBundle,
  [providerBundle.name]: providerBundle,
  [webAppBundle.name]: webAppBundle,
};

/**
 * @description First-party bundle in registration order
 * @const BUILTIN_BUNDLE_ORDER
 * @category Plugins
 */
export const BUILTIN_BUNDLE_ORDER: readonly string[] = [
  baseBundle.name,
  providerBundle.name,
  webAppBundle.name,
];

/**
 * @description Profiles shipped inside the harness package
 * @const BUILTIN_PROFILES
 * @category Plugins
 */
export const BUILTIN_PROFILES: Record<string, HarnessProfile> = {
  base: {
    name: "base",
    bundles: [baseBundle.name, providerBundle.name],
  },
  web: {
    name: "web",
    bundles: [baseBundle.name, providerBundle.name, webAppBundle.name],
  },
};

/**
 * @description Resolve a built-in bundle by name
 * @param {string} name - the bundle name.
 * @return {HarnessBundle} the bundle.
 * @throws {PluginLoadError} when the bundle is unknown.
 * @function resolveBundle
 * @category Plugins
 */
export function resolveBundle(name: string): HarnessBundle {
  const bundle = BUILTIN_BUNDLES[name];
  if (!bundle) {
    throw new PluginLoadError(
      `Unknown built-in harness bundle "${name}"`
    );
  }
  return bundle;
}

/**
 * @description Resolve a profile by name, defaulting to the web profile
 * @summary Unknown names are treated as the web profile so a stale environment
 * value cannot prevent the server from booting; the resolved name is returned
 * so callers can log the effective profile.
 * @param {string} [name] - the requested profile.
 * @return {HarnessProfile} the resolved profile.
 * @function resolveProfile
 * @category Plugins
 */
export function resolveProfile(name?: string): HarnessProfile {
  if (name && BUILTIN_PROFILES[name]) return BUILTIN_PROFILES[name];
  return BUILTIN_PROFILES.web;
}

/**
 * @description Whether a profile mounts the web surface
 * @param {HarnessProfile} profile - the profile to inspect.
 * @return {boolean} true when the web-app bundle is present.
 * @function includesWebSurface
 * @category Plugins
 */
export function includesWebSurface(profile: HarnessProfile): boolean {
  return profile.bundles.includes(webAppBundle.name);
}

export { baseBundle, webAppBundle };
