import "reflect-metadata";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { Environment } from "@decaf-ts/logging";
import {
  DEFAULT_LLM_TIMEOUT_MS,
  type LlmProvider,
} from "./llm/LlmService";
import { HarnessError } from "../../shared/errors";
import {
  isToolGuardMode,
  type ToolGuardMode,
} from "./tools/pipeline";
import { DefaultHarnessToolsEnvironment } from "./tools/ToolRegistry";

/**
 * @description Persistence adapter choices exposed by the harness configuration
 * @summary `fs` is the restart-safe default; `ram` is the deterministic
 * in-memory adapter used by tests.
 * @typedef HarnessPersistenceAdapter
 * @category Core
 */
export type HarnessPersistenceAdapter = "fs" | "ram";

/**
 * @description Typed shape of the harness configuration
 * @summary Mirrors the plan's grouped `Environment.accumulate` configuration.
 * Every group is a domain (`harness`, `persistence`, `logging`, `plugins`) and
 * runtime overrides use the `GROUP__KEY` path format, for example
 * `HARNESS__PORT=3080`, `HARNESS__LLM__PROVIDER=mock`,
 * `HARNESS__GUARD=auto`, `HARNESS__AUTH__TOKEN=...`,
 * `HARNESS__CORS__ORIGINS=https://dev.example`,
 * `PERSISTENCE__ADAPTER=ram`, `PLUGINS__ROOTS__0=./fixtures`,
 * `PLUGINS__ENABLED__0=my-harness-plugin`. `plugins.enabled` is the boot
 * allowlist; `plugins.disabled` is the kill-switch and wins over it.
 * `DEFAULT_ENABLED_PLUGINS` (`@decaf-ts/harness-genui`, `@decaf-ts/harness-open-in-app`,
 * `@decaf-ts/harness-files`, `@decaf-ts/harness-git`, `@decaf-ts/harness-core`, `@decaf-ts/harness-commands`, `@decaf-ts/harness-skills`,
 * `@decaf-ts/harness-providers`, `@decaf-ts/harness-workspaces`, `@decaf-ts/harness-usage`, `@decaf-ts/harness-chat`,
 * `@decaf-ts/harness-side-panel`, `@decaf-ts/harness-agents`) are always added on top of `plugins.enabled`, so `PLUGINS__ENABLED__N` entries only add plugins
 * and `PLUGINS__DISABLED__N` is the only way to turn a default off. An explicit
 * `enabledPlugins` boot option replaces defaults and environment alike. `LOCKED_PLUGINS` stay on whatever
 * these lists say.
 * `harness.auth.token` (empty by default) is the bearer token required by the
 * REST and live-event-stream guards; when it is empty those guards only permit
 * requests while the server is bound to loopback, so a non-loopback bind fails
 * closed.
 * @interface HarnessServerEnvironmentShape
 * @category Core
 */
export interface HarnessServerEnvironmentShape {
  harness: {
    home: string;
    host: string;
    port: number;
    profile: string;
    llm: {
      provider: LlmProvider;
      baseUrl: string;
      apiKey: string;
      model: string;
      timeoutMs: number;
    };
    guard: typeof DefaultHarnessToolsEnvironment.harness.guard;
    /**
     * REST and live-event-stream authentication settings.
     * `token` is the expected `Authorization: Bearer` value; an empty token
     * means REST and streams are trusted only on a loopback bind, and a
     * non-loopback bind without a token rejects every request (fail closed).
     */
    auth: {
      token: string;
    };
    cors: {
      origins: string[];
    };
    tools: typeof DefaultHarnessToolsEnvironment.harness.tools;
  };
  llm: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
  persistence: {
    adapter: HarnessPersistenceAdapter;
    root: string;
    alias: string;
    watch: boolean;
  };
  logging: {
    level: string;
    style: boolean;
  };
  plugins: {
    /**
     * Plugin loading mode. `source` loads plugins from their compiled package
     * folders in place, `npm` loads them from npm-installed modules, and
     * `auto` derives the mode from the configured source roots. Creator skills
     * and the creator console load independently of this mode. A harness workspace (a folder an
     * agent can browse) is unrelated to npm workspaces; this mode only
     * describes how plugin packages are resolved.
     */
    mode: "source" | "npm" | "auto";
    roots: string[];
    /** Compiled-source roots whose children are built plugin packages. */
    sourceRoots: string[];
    enabled: string[];
    disabled: string[];
    registries: string[];
    /**
     * Whether the opt-in plugin file watcher is started at boot. Defaults to
     * false so no runtime behavior changes unless the operator opts in (for
     * example with `PLUGINS__WATCH=true` or `HARNESS__PLUGINS__WATCH=true`).
     */
    watch: boolean;
    /** Per-plugin watcher debounce window in milliseconds; defaults to 150. */
    watchDebounceMs: number;
  };
}

/**
 * @description Immutable harness configuration
 * @summary Defined once at import time and only read afterwards; runtime code
 * must never accumulate or mutate it. The core runtime keeps its own
 * `LlmEnvironment`/`HarnessToolsEnvironment` definitions that read the same
 * `HARNESS__*` variables, so both layers stay consistent.
 * @const HarnessServerEnvironment
 * @category Core
 */
export const HarnessServerEnvironment =
  Environment.accumulate<HarnessServerEnvironmentShape>({
    harness: {
      home: "~/.decaf-harness",
      host: "127.0.0.1",
      port: 3080,
      profile: "web",
      llm: {
        provider: "custom",
        baseUrl: "",
        apiKey: "",
        model: "",
        timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
      },
      guard: { ...DefaultHarnessToolsEnvironment.harness.guard },
      auth: {
        token: "",
      },
      cors: {
        origins: [],
      },
      tools: { ...DefaultHarnessToolsEnvironment.harness.tools },
    },
    llm: {
      baseUrl: "",
      apiKey: "",
      model: "",
    },
    persistence: {
      adapter: "fs",
      root: "./.harness/data",
      alias: "harness",
      watch: false,
    },
    logging: {
      level: "info",
      style: false,
    },
    plugins: {
      mode: "auto",
      roots: [],
      sourceRoots: [],
      enabled: [],
      disabled: [],
      registries: [],
      watch: false,
      watchDebounceMs: 150,
    },
  });

/**
 * @description The harness configuration singleton
 * @const env
 * @category Core
 */
export const env = HarnessServerEnvironment;

/**
 * @description Captures the current harness environment configuration
 * @summary Returns the `harness`, `llm`, `persistence`, `logging`, and
 * `plugins` groups from the shared {@link env} singleton so read-only
 * inspection providers and tools can render configuration without exposing
 * the mutable accumulator.
 * @return {HarnessServerEnvironmentShape} the current configuration groups.
 * @function harnessEnvSnapshot
 * @category Core
 * @memberOf module:harness
 */
export function harnessEnvSnapshot(): HarnessServerEnvironmentShape {
  const source = env as unknown as HarnessServerEnvironmentShape;
  return {
    harness: source.harness,
    llm: source.llm,
    persistence: source.persistence,
    logging: source.logging,
    plugins: source.plugins,
  };
}

/**
 * @description Resolve and validate the configured tool guard mode
 * @summary Reads `HARNESS__GUARD` directly once for the live server path so the
 * core `harness.guard.mode` object is never shadowed by the server's string
 * variable. The default is `ask`, which fails closed with
 * `APPROVAL_UNAVAILABLE` when no approval handler is configured;
 * `HARNESS__GUARD=auto` is the explicit opt-in. A value outside
 * `auto`/`ask`/`never` throws at configuration time instead of falling back
 * silently.
 * @returns {ToolGuardMode} the validated guard mode.
 * @throws {HarnessError} named `ConfigurationError` (400) for an unknown mode.
 * @function resolveToolGuardMode
 * @category Core
 */
export function resolveToolGuardMode(): ToolGuardMode {
  const runtime = (
    globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process;
  const configured: unknown = runtime?.env?.HARNESS__GUARD;
  const mode: unknown =
    typeof configured === "undefined"
      ? DefaultHarnessToolsEnvironment.harness.guard.mode
      : configured;
  if (!isToolGuardMode(mode)) {
    throw new HarnessError(
      `Unknown tool guard mode "${String(mode)}"; expected auto, ask or never`,
      "ConfigurationError",
      400
    );
  }
  return mode;
}

/**
 * @description Normalize an environment-backed array value
 * @summary Environment arrays are exposed through a path-composing proxy that
 * does not implement `Symbol.iterator`, and its `Array.prototype` methods (and
 * `length`) are bound to the seeded default array, so `slice`, spread, and
 * `for..of` cannot observe runtime indexed overrides. This helper unwraps
 * either a real array or an array-backed proxy by reading `value[index]`
 * directly from zero upward until the first `undefined`, or parses a
 * comma-separated string override, into a plain string array.
 * @param {unknown} value - the environment value.
 * @return {string[]} a plain string array.
 * @function envStringArray
 * @category Core
 */
export function envStringArray(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  const out: string[] = [];
  for (let index = 0; ; index += 1) {
    const entry = (value as Record<number, unknown>)[index];
    if (typeof entry === "undefined") break;
    out.push(String(entry));
  }
  return out;
}

/**
 * @description Plugin packages enabled on every boot unless disabled
 * @summary Ships `@decaf-ts/harness-genui`, `@decaf-ts/harness-open-in-app`,
 * `@decaf-ts/harness-files`, `@decaf-ts/harness-git`, `@decaf-ts/harness-core`, `@decaf-ts/harness-commands`, `@decaf-ts/harness-skills`,
 * `@decaf-ts/harness-providers`, `@decaf-ts/harness-workspaces`, `@decaf-ts/harness-usage`,
 * `@decaf-ts/harness-chat`, `@decaf-ts/harness-side-panel` and `@decaf-ts/harness-agents`.
 * The default plugin layer is applied by `resolveEnabledPlugins`, so
 * seeded values never live inside the `plugins.enabled` environment array and
 * cannot be erased by an indexed `PLUGINS__ENABLED__0` override. Operators turn
 * a default off with `PLUGINS__DISABLED__N`, except {@link LOCKED_PLUGINS}; embedders and tests pass an
 * explicit `enabledPlugins` boot option to replace the whole allowlist.
 * @const DEFAULT_ENABLED_PLUGINS
 * @category Core
 */
export const DEFAULT_ENABLED_PLUGINS: readonly string[] = [
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-open-in-app",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-git",
  "@decaf-ts/harness-core",
  "@decaf-ts/harness-commands",
  "@decaf-ts/harness-skills",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-workspaces",
  "@decaf-ts/harness-usage",
  "@decaf-ts/harness-chat",
  "@decaf-ts/harness-side-panel",
  "@decaf-ts/harness-agents",
];

/**
 * @description Plugin packages that changed name
 * @summary An installation made before the change may still name the old package in the environment,
 * on the command line or in the patch overlay. Reads resolve the old name through {@link currentPluginName}.
 * The agents plugin was `@decaf-ts/harness-studio-agents`; its old name is read as `@decaf-ts/harness-agents`.
 * @const RENAMED_PLUGINS
 * @category Core
 */
const RENAMED_PLUGINS: ReadonlyMap<string, string> = new Map([
  ["@decaf-ts/harness-settings", "@decaf-ts/harness-core"],
  ["@decaf-ts/harness-open-with", "@decaf-ts/harness-open-in-app"],
  ["@decaf-ts/harness-studio-agents", "@decaf-ts/harness-agents"],
]);

/**
 * @description Current package name of a plugin that changed name
 * @summary Returns the new name of a renamed plugin, as stored in {@link RENAMED_PLUGINS}, and the given name otherwise.
 * @param {string} name - the package name as it was stored or given.
 * @return {string} the current package name.
 * @function currentPluginName
 * @category Core
 */
export function currentPluginName(name: string): string {
  return RENAMED_PLUGINS.get(name) ?? name;
}

/**
 * @description Plugin packages that can never be turned off
 * @summary The screens and the agent roster need them: `@decaf-ts/harness-core`, `@decaf-ts/harness-workspaces`,
 * `@decaf-ts/harness-chat`, `@decaf-ts/harness-side-panel` and `@decaf-ts/harness-agents`. `PLUGINS__DISABLED__N`,
 * an explicit `enabledPlugins` boot option, the patch overlay, the disable and remove routes and the `harness_plugins`
 * tool do not reach them; every other plugin keeps its switch. The agents plugin is on by the owner's word:
 * whoever had the old plugin off gets it back.
 * @const LOCKED_PLUGINS
 * @category Core
 */
export const LOCKED_PLUGINS: readonly string[] = [
  "@decaf-ts/harness-core",
  "@decaf-ts/harness-workspaces",
  "@decaf-ts/harness-chat",
  "@decaf-ts/harness-side-panel",
  "@decaf-ts/harness-agents",
];

/**
 * @description Resolve the effective plugin allowlist from defaults, env and CLI
 * @summary Returns the default plugins followed by the environment and
 * command-line entries, de-duplicated with empty strings removed.
 * `plugins.disabled` is not consulted here; the loader gives it precedence.
 * @param {string[]} fromEnv - entries read from `PLUGINS__ENABLED__N`.
 * @param {string[]} [fromCli] - entries read from the command line.
 * @param {readonly string[]} [defaults] - default plugin names to prepend.
 * @return {string[]} the resolved allowlist.
 * @function resolveEnabledPlugins
 * @category Core
 */
export function resolveEnabledPlugins(
  fromEnv: string[],
  fromCli: string[] = [],
  defaults: readonly string[] = DEFAULT_ENABLED_PLUGINS
): string[] {
  const out: string[] = [];
  for (const value of [...defaults, ...fromEnv, ...fromCli]) {
    const name = value.trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/**
 * @description Expand a leading `~` into the current user's home directory
 * @param {string} value - the configured path.
 * @return {string} the absolute path.
 * @function expandHomePath
 * @category Core
 */
export function expandHomePath(value: string): string {
  if (!value) return value;
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return join(homedir(), value.slice(2));
  }
  return value;
}

/** Active harness home resolved at start by `resolveHarnessHomeAtStart`, or `undefined` before start. */
let resolvedHarnessHome: string | undefined;

/**
 * @description Set the harness home resolved at start
 * @summary Called once by the home owner (`core/home/harnessHome.ts`) with the
 * folder the server must use (the environment variable, the stored choice
 * after its verified copy, or the default). Tests and embedders that never
 * resolve it keep the environment/default fallback of
 * {@link resolveHarnessHome}.
 * @param {string|undefined} path - the absolute folder to use, or `undefined` to clear it.
 * @return {void}
 * @function setResolvedHarnessHome
 * @category Core
 */
export function setResolvedHarnessHome(path: string | undefined): void {
  resolvedHarnessHome = path ? resolve(expandHomePath(path)) : undefined;
}

/**
 * @description Resolve the harness home directory
 * @summary Returns the folder resolved at start when
 * {@link setResolvedHarnessHome} set one; otherwise expands `~`, keeps
 * absolute paths, and resolves relative paths against the process working
 * directory from `HARNESS__HOME` (default `~/.decaf-harness`).
 * @return {string} the absolute harness home path.
 * @function resolveHarnessHome
 * @category Core
 */
export function resolveHarnessHome(): string {
  if (resolvedHarnessHome) return resolvedHarnessHome;
  const expanded = expandHomePath(env.harness.home);
  return isAbsolute(expanded) ? expanded : resolve(expanded);
}

/**
 * @description Resolve the persistence root directory
 * @return {string} the absolute persistence root.
 * @throws {HarnessError} named `ConfigurationError` (400) when a `HARNESS__PERSISTENCE__*` variable is
 * set: nothing reads it, so the server would open the default data folder
 * instead of the intended one.
 * @function resolvePersistenceRoot
 * @category Core
 */
export function resolvePersistenceRoot(): string {
  const ignored = Object.keys(process.env).find((key) =>
    key.startsWith("HARNESS__PERSISTENCE__")
  );
  if (ignored) {
    throw new HarnessError(
      `${ignored} is not read; set ${ignored.slice("HARNESS__".length)} instead`,
      "ConfigurationError",
      400
    );
  }
  const expanded = expandHomePath(env.persistence.root);
  return isAbsolute(expanded) ? expanded : resolve(expanded);
}

/**
 * @description Resolve a path relative to the harness home
 * @param {...string} segments - path segments appended to the home directory.
 * @return {string} the joined absolute path.
 * @function harnessHomePath
 * @category Core
 */
export function harnessHomePath(...segments: string[]): string {
  return join(resolveHarnessHome(), ...segments);
}

/**
 * @description Resolve a path inside the one folder of what is downloaded
 * @summary `<harness home>/externals`; models live in `externals/models/<kind>/<id>/`.
 * @param {...string} segments - path segments appended to the externals folder.
 * @return {string} the joined absolute path.
 * @function harnessExternalsPath
 * @category Core
 */
export function harnessExternalsPath(...segments: string[]): string {
  return harnessHomePath("externals", ...segments);
}
