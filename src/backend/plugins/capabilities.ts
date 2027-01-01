import { HarnessError } from "../../shared/errors";
import type { HarnessPluginManifest } from "./types";
import type { BundleContext } from "./types";

/**
 * @description Capabilities a v2 plugin manifest may declare
 * @summary Capabilities are a coarse allowlist over the registration surfaces
 * carried by {@link BundleContext}. A capability that is not declared grants
 * nothing; calls into an undeclared surface fail closed. The `control`
 * capability gates access to the allowlisted {@link BundleControlSurface} hub
 * exposed on `BundleContext.control`.
 * @const PLUGIN_CAPABILITIES
 * @category Plugins
 */
export const PLUGIN_CAPABILITIES = [
  "panels",
  "models",
  "tools",
  "services",
  "controllers",
  "events",
  "skills",
  "llm",
  "generator",
  "commands",
  "control",
] as const;

/**
 * @description One normalized plugin capability
 * @typedef PluginCapability
 * @category Plugins
 */
export type PluginCapability = (typeof PLUGIN_CAPABILITIES)[number];

/**
 * @description Canonical capability lookup for declared capability strings
 * @summary Maps plural capability names and their singular or legacy shorthand
 * aliases onto {@link PluginCapability}, including `control` / `controls` /
 * `control-surface` onto `control`.
 * @const CAPABILITY_ALIASES
 * @category Plugins
 */
const CAPABILITY_ALIASES: Readonly<Record<string, PluginCapability>> = {
  panel: "panels",
  panels: "panels",
  page: "panels",
  pages: "panels",
  flow: "panels",
  flows: "panels",
  theme: "panels",
  themes: "panels",
  locale: "panels",
  locales: "panels",
  model: "models",
  models: "models",
  tool: "tools",
  tools: "tools",
  service: "services",
  services: "services",
  controller: "controllers",
  controllers: "controllers",
  route: "controllers",
  routes: "controllers",
  event: "events",
  events: "events",
  skill: "skills",
  skills: "skills",
  llm: "llm",
  "llm-provider": "llm",
  generator: "generator",
  generators: "generator",
  command: "commands",
  commands: "commands",
  control: "control",
  controls: "control",
  "control-surface": "control",
};

/**
 * @description Capability requirements for each {@link BundleContext} surface key
 * @summary A context member is usable when the plugin declares at least one of
 * its listed capabilities; unlisted members fail closed. The `control` key
 * requires the `control` capability.
 * @const KEY_CAPABILITIES
 * @category Plugins
 */
const KEY_CAPABILITIES: Readonly<
  Record<string, readonly PluginCapability[]>
> = {
  bus: ["events"],
  sessionEventTypes: ["events"],
  tools: ["tools"],
  prompts: ["tools"],
  skills: ["skills"],
  skillCatalog: ["skills"],
  registerSkillProvider: ["skills"],
  sessions: ["services"],
  agents: ["services"],
  secrets: ["services"],
  installer: ["services"],
  gpu: ["services"],
  commandEnvironment: ["services"],
  serverPort: ["services"],
  llm: ["llm", "services"],
  llmCore: ["llm"],
  plugins: ["services"],
  pluginWatcher: ["services"],
  services: ["services"],
  provide: ["services"],
  registerService: ["services"],
  scope: ["services"],
  inject: ["services"],
  extend: ["services"],
  isolate: ["services"],
  resolve: ["services"],
  require: ["services"],
  registry: ["panels", "services"],
  contributions: ["panels", "commands"],
  pluginHttp: ["controllers"],
  commands: ["commands"],
  registerContribution: ["panels", "commands"],
  registerCommand: ["commands"],
  registerModel: ["models"],
  registerPanel: ["panels"],
  registerPage: ["panels"],
  registerFlowStep: ["panels"],
  registerTheme: ["panels"],
  registerLocaleNamespace: ["panels"],
  registerGenerator: ["generator"],
  registerLlmProvider: ["llm"],
  enableSse: ["controllers"],
  registerController: ["controllers"],
  registerRoute: ["controllers"],
  control: ["control"],
};

const SAFE_CONTEXT_KEYS = new Set([
  "plugin",
  "pluginId",
  "apiVersion",
  "context",
  "config",
  "onConfigChange",
  "effect",
  "kinds",
  "harnessHome",
]);

/**
 * @description Normalize the capability strings a manifest declares
 * @summary Accepts both the plural contract names and the singular aliases
 * used by older fixtures. Unknown strings are ignored, which can only narrow
 * the grant set, never widen it.
 * @param {string[]} [raw] - declared capability strings.
 * @return {Set<PluginCapability>} the normalized capability set.
 * @function normalizePluginCapabilities
 * @category Plugins
 */
export function normalizePluginCapabilities(
  raw: readonly string[] | undefined
): Set<PluginCapability> {
  const granted = new Set<PluginCapability>();
  for (const entry of raw ?? []) {
    if (typeof entry !== "string") continue;
    const capability = CAPABILITY_ALIASES[entry.trim().toLowerCase()];
    if (capability) granted.add(capability);
  }
  return granted;
}

/**
 * @description List capability strings that do not map to a known capability
 * @summary Used by manifest validation to reject unknown v2 capability names
 * while still accepting the documented singular/legacy aliases. Non-string
 * entries are reported as unknown so malformed capability arrays fail closed.
 * @param {unknown[]} raw - declared capability entries.
 * @return {string[]} the raw unknown entries in declaration order.
 * @function unknownPluginCapabilities
 * @category Plugins
 */
export function unknownPluginCapabilities(
  raw: readonly unknown[] | undefined
): string[] {
  const unknown: string[] = [];
  for (const entry of raw ?? []) {
    if (typeof entry !== "string") {
      unknown.push(String(entry));
      continue;
    }
    if (!CAPABILITY_ALIASES[entry.trim().toLowerCase()]) {
      unknown.push(entry);
    }
  }
  return unknown;
}

/**
 * @description Whether a manifest is subject to capability enforcement
 * @summary v2 manifests declare the capability contract, so they are always
 * enforced (an omitted or empty list grants nothing). Legacy v1 manifests
 * predate capabilities and keep their existing full-grant behavior.
 * @param {HarnessPluginManifest} manifest - the discovered manifest.
 * @return {boolean} true when the v2 contract applies.
 * @function enforcesCapabilities
 * @category Plugins
 */
export function enforcesCapabilities(manifest: HarnessPluginManifest): boolean {
  return manifest.apiVersion === 2;
}

function deniedCapability(
  surface: string,
  required: readonly PluginCapability[]
): never {
  throw new HarnessError(
    `Plugin surface "${surface}" requires one of the declared capabilities: ${required.join(
      ", "
    )}`,
    "PluginCapabilityError",
    403
  );
}

function deniedSurface(
  surface: string,
  required: readonly PluginCapability[]
): any {
  const fail = () => deniedCapability(surface, required);
  return new Proxy(fail, {
    apply: fail,
    construct: fail,
    get: (_target, property) => {
      if (property === "then") return undefined;
      return fail;
    },
  });
}

function deniedUnlistedSurface(surface: string): any {
  const fail = (): never => {
    throw new HarnessError(
      `Plugin surface "${surface}" is not available to capability-restricted plugins`,
      "PluginCapabilityError",
      403
    );
  };
  return new Proxy(fail, {
    apply: fail,
    construct: fail,
    get: (_target, property) => {
      if (property === "then") return undefined;
      return fail;
    },
  });
}

/**
 * @description Restrict a bundle context to the declared capability set
 * @summary Wraps the fully populated context in a proxy that replaces every
 * surface whose capability was not declared with a throwing stub. Reading a
 * denied surface always fails on use, so a plugin cannot register a tool,
 * panel, controller, model, listener, or service it did not declare. The trap
 * also covers `getOwnPropertyDescriptor`, so descriptor reads (for example
 * `Object.getOwnPropertyDescriptor` or `Reflect.getOwnPropertyDescriptor`)
 * cannot recover a denied surface that the `get` trap would have blocked; a
 * denied descriptor reports a non-enumerable, read-only throwing stub.
 * @param {T} context - the fully populated bundle context.
 * @param {ReadonlySet<PluginCapability>} granted - the declared capabilities.
 * @return {T} the capability-restricted context.
 * @function restrictBundleContext
 * @category Plugins
 */
export function restrictBundleContext<T extends BundleContext>(
  context: T,
  granted: ReadonlySet<PluginCapability>
): T {
  const denied = (
    _target: object,
    property: string
  ):
    | { required: readonly PluginCapability[] }
    | { unlisted: true }
    | undefined => {
    const required = KEY_CAPABILITIES[property];
    if (required) {
      return required.some((capability) => granted.has(capability))
        ? undefined
        : { required };
    }
    if (SAFE_CONTEXT_KEYS.has(property) || property === "then") return undefined;
    return { unlisted: true };
  };
  const stub = (
    property: string,
    denial: { required: readonly PluginCapability[] } | { unlisted: true }
  ): unknown =>
    "unlisted" in denial
      ? deniedUnlistedSurface(property)
      : deniedSurface(property, denial.required);
  return new Proxy(context, {
    get(target, property, receiver) {
      if (typeof property === "string") {
        const denial = denied(target, property);
        if (denial) return stub(property, denial);
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (typeof property === "string") {
        const denial = denied(target, property);
        if (denial) {
          return {
            configurable: true,
            enumerable: false,
            writable: false,
            value: stub(property, denial),
          };
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
  });
}

/**
 * @description Prepare the grant set for a plugin activation
 * @param {HarnessPluginManifest} manifest - the plugin manifest.
 * @return {Set<PluginCapability> | undefined} undefined for legacy v1
 * manifests (full grants); the declared set otherwise.
 * @function capabilitiesForManifest
 * @category Plugins
 */
export function capabilitiesForManifest(
  manifest: HarnessPluginManifest
): Set<PluginCapability> | undefined {
  return enforcesCapabilities(manifest)
    ? normalizePluginCapabilities(manifest.capabilities)
    : undefined;
}
