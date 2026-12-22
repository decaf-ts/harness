import "reflect-metadata";
import { PluginLoadError } from "../../shared/errors";
import type { HarnessBundle, HarnessProfile } from "../types";
import { baseBundle } from "./base.bundle";
import { providerBundle } from "./provider.bundle";
import { aiBundle } from "./ai.bundle";
import { webAppBundle } from "./web-app.bundle";
import { commandsBundle } from "./commands.bundle";

/**
 * @description Bundles shipped inside the harness package
 * @const BUILTIN_BUNDLES
 * @category Plugins
 */
const sdkAppBundle: HarnessBundle = {
  name: "sdk-app",
  register(ctx): void {
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:sdk-app",
          order: -860,
          text: "An SDK client is attached through the harness stdio JSON-RPC surface; stream progress as session events.",
        },
        ctx.context
      )
    );
  },
};

const acpAppBundle: HarnessBundle = {
  name: "acp-app",
  register(ctx): void {
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:acp-app",
          order: -860,
          text: "An Agent Client Protocol client is attached through the harness stdio JSON-RPC surface; announce progress as ordered session/update frames.",
        },
        ctx.context
      )
    );
  },
};

const hostAppBundle: HarnessBundle = {
  name: "host-app",
  register(ctx): void {
    ctx.effect(
      ctx.prompts.section(
        {
          name: "harness:host-app",
          order: -855,
          text: "A harness host surface serves the static shell, directory picker, open-in-app, and plugin inventory routes; host access is governed by token or desktop authentication.",
        },
        ctx.context
      )
    );
  },
};

export const BUILTIN_BUNDLES: Record<string, HarnessBundle> = {
  [baseBundle.name]: baseBundle,
  [providerBundle.name]: providerBundle,
  [aiBundle.name]: aiBundle,
  [webAppBundle.name]: webAppBundle,
  [commandsBundle.name]: commandsBundle,
  [sdkAppBundle.name]: sdkAppBundle,
  [acpAppBundle.name]: acpAppBundle,
  [hostAppBundle.name]: hostAppBundle,
};

/**
 * @description First-party bundle in registration order
 * @const BUILTIN_BUNDLE_ORDER
 * @category Plugins
 */
export const BUILTIN_BUNDLE_ORDER: readonly string[] = [
  baseBundle.name,
  providerBundle.name,
  aiBundle.name,
  webAppBundle.name,
  commandsBundle.name,
  sdkAppBundle.name,
  acpAppBundle.name,
  hostAppBundle.name,
];

/**
 * @description Profiles shipped inside the harness package
 * @const BUILTIN_PROFILES
 * @category Plugins
 */
export const BUILTIN_PROFILES: Record<string, HarnessProfile> = {
  base: {
    name: "base",
    bundles: [baseBundle.name, providerBundle.name, aiBundle.name],
  },
  headless: {
    name: "headless",
    bundles: [baseBundle.name, providerBundle.name, aiBundle.name],
  },
  web: {
    name: "web",
    bundles: [
      baseBundle.name,
      providerBundle.name,
      aiBundle.name,
      webAppBundle.name,
      commandsBundle.name,
      hostAppBundle.name,
    ],
  },
  desktop: {
    name: "desktop",
    bundles: [
      baseBundle.name,
      providerBundle.name,
      aiBundle.name,
      webAppBundle.name,
      commandsBundle.name,
      hostAppBundle.name,
    ],
  },
  sdk: {
    name: "sdk",
    bundles: [baseBundle.name, providerBundle.name, aiBundle.name, sdkAppBundle.name],
  },
  acp: {
    name: "acp",
    bundles: [baseBundle.name, providerBundle.name, aiBundle.name, acpAppBundle.name],
  },
  "acp-app": {
    name: "acp-app",
    bundles: [baseBundle.name, providerBundle.name, aiBundle.name, acpAppBundle.name],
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

export {
  baseBundle,
  providerBundle,
  aiBundle,
  webAppBundle,
  sdkAppBundle,
  acpAppBundle,
  hostAppBundle,
};
