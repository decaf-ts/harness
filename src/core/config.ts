import "reflect-metadata";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { Environment } from "@decaf-ts/logging";
import {
  DEFAULT_LLM_TIMEOUT_MS,
  type LlmProvider,
} from "./llm/LlmService";
import { HarnessError } from "../shared/errors";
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
        provider: "deepseek",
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

/**
 * @description Resolve the harness home directory
 * @summary Expands `~`, keeps absolute paths, and resolves relative paths
 * against the process working directory.
 * @return {string} the absolute harness home path.
 * @function resolveHarnessHome
 * @category Core
 */
export function resolveHarnessHome(): string {
  const expanded = expandHomePath(env.harness.home);
  return isAbsolute(expanded) ? expanded : resolve(expanded);
}

/**
 * @description Resolve the persistence root directory
 * @return {string} the absolute persistence root.
 * @function resolvePersistenceRoot
 * @category Core
 */
export function resolvePersistenceRoot(): string {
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
