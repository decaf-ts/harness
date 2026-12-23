import { Injectables } from "@decaf-ts/injectable-decorators";
import { HarnessError } from "../../../shared/errors";

/**
 * Logical core seams that plugins may replace at runtime. Scoping and seam
 * replacement are composition features, not a security boundary: they apply to
 * services resolved through `BundleContext`/`HarnessRegistry`; decaf `@service`
 * singletons installed here are routed through the seam proxy, but otherwise
 * remain process-global.
 */
export const REPLACEABLE_SEAM_KEYS = [
  "tools",
  "prompts",
  "llm",
  "sessions",
  "agents",
] as const;

/**
 * @description Names of the core seams a plugin may replace at runtime
 * @typedef ReplaceableSeamKey
 * @category Registry
 */
export type ReplaceableSeamKey = (typeof REPLACEABLE_SEAM_KEYS)[number];

/**
 * @description Service keys backing each replaceable core seam
 * @summary Maps a seam capability key to its decaf `@service` injectable key,
 * allowing seam replacement to address both names through one registry.
 * @const REPLACEABLE_SEAM_SERVICE_KEYS
 * @category Registry
 */
export const REPLACEABLE_SEAM_SERVICE_KEYS: Readonly<
  Record<ReplaceableSeamKey, string>
> = {
  tools: "harness-tools",
  prompts: "harness-prompts",
  llm: "harness-llm",
  sessions: "harness-sessions",
  agents: "harness-agents",
};

/**
 * @description Service keys and aliases that plugins must never replace
 * @summary Covers security- and control-plane capabilities such as approval,
 * guard, secret, credential, evaluator, loader, configuration, audit, and
 * policy services.
 * @const PROTECTED_SEAM_KEYS
 * @category Registry
 */
export const PROTECTED_SEAM_KEYS = [
  "guard",
  "guards",
  "approval",
  "approvals",
  "approval-broker",
  "secrets",
  "secret",
  "secret-store",
  "credentials",
  "credential",
  "evaluator",
  "evaluators",
  "eval",
  "evals",
  "evaluation",
  "loader",
  "loader-trust",
  "plugin-loader",
  "config",
  "configuration",
  "audit",
  "redaction",
  "policy",
  "creator-policy",
] as const;

const PROTECTED_SEAM_KEY_SET = new Set<string>(PROTECTED_SEAM_KEYS);

const UNSAFE_SERVICE_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

const SERVICE_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const RESERVED_PLUGIN_SERVICE_KEYS = new Set(
  [
    "bus",
    "context",
    "config",
    "configuration",
    "contributions",
    "commands",
    "plugin",
    "pluginHttp",
    "pluginWatcher",
    "plugins",
    "provide",
    "registry",
    "registerService",
    "scope",
    "skillCatalog",
    "skills",
    "sessions",
    "agents",
    "llm",
    "tools",
    "prompts",
    "services",
    "secrets",
  ].map((key) => key.toLowerCase())
);

const REVERSE_SEAM_SERVICE_KEYS = new Map<string, ReplaceableSeamKey>(
  REPLACEABLE_SEAM_KEYS.map((key) => [
    REPLACEABLE_SEAM_SERVICE_KEYS[key],
    key,
  ])
);

/**
 * @description Event emitted when a core seam is replaced or restored
 * @interface CoreSeamChangeEvent
 * @category Registry
 */
export interface CoreSeamChangeEvent {
  readonly type: "replaced" | "restored";
  readonly key: string;
  readonly owner: string;
}

/**
 * @description Listener notified whenever a core seam changes
 * @typedef CoreSeamChangeListener
 * @category Registry
 */
export type CoreSeamChangeListener = (event: CoreSeamChangeEvent) => void;

/**
 * @description Runtime seam over a core service capability
 * @summary Tracks replaced implementations as a stack, exposes the current
 * implementation, and returns a stable delegating proxy for consumers.
 * @template T The seam implementation object type.
 * @interface CoreSeam
 * @category Registry
 */
export interface CoreSeam<T extends object> {
  readonly key: string;
  readonly base: T;
  current(): T;
  replace(next: T, owner: string): () => void;
  proxy(): T;
}

/**
 * @description One replacement entry on a core seam stack
 * @template T The seam implementation object type held by this entry.
 * @interface CoreSeamEntry
 * @category Registry
 */
export interface CoreSeamEntry<T extends object> {
  readonly owner: string;
  readonly value: T;
}

/**
 * @description Type guard testing whether a key is an allowed replaceable seam
 * @param {string} key - candidate seam key.
 * @return {boolean} true when `key` is in {@link REPLACEABLE_SEAM_KEYS}.
 * @function isReplaceableSeamKey
 */
export function isReplaceableSeamKey(
  key: string
): key is ReplaceableSeamKey {
  return (REPLACEABLE_SEAM_KEYS as readonly string[]).includes(key);
}

/**
 * @description Tests whether a key names a protected, non-replaceable seam
 * @param {string} key - candidate seam or service key.
 * @return {boolean} true when the normalized key is in the protected set.
 * @function isProtectedSeamKey
 */
export function isProtectedSeamKey(key: string): boolean {
  return PROTECTED_SEAM_KEY_SET.has(key.trim().toLowerCase());
}

/**
 * @description Validates a service key before it is provided through the registry
 * @summary Rejects empty keys, protected control-plane keys, unsafe prototype
 * names, and keys outside the allowed namespace.
 * @param {string} key - candidate service key.
 * @return {string} the trimmed, validated service key.
 * @throws {CoreSeamCapabilityError} when the key is empty, protected, or malformed.
 * @function assertRegistryServiceKey
 * @category Registry
 */
export function assertRegistryServiceKey(key: string): string {
  const normalized = typeof key === "string" ? key.trim() : "";
  if (!normalized) {
    throw new HarnessError("Cannot provide a service without a key");
  }
  if (isProtectedSeamKey(normalized)) {
    throw new CoreSeamCapabilityError(
      `Service key "${normalized}" is protected and cannot be provided by a plugin`
    );
  }
  if (
    UNSAFE_SERVICE_KEYS.has(normalized.toLowerCase()) ||
    !SERVICE_KEY_PATTERN.test(normalized)
  ) {
    throw new CoreSeamCapabilityError(
      `Service key "${normalized}" is not in the allowed non-protected namespace`
    );
  }
  return normalized;
}

/**
 * @description Validates a service key provided by a plugin
 * @summary Applies registry key validation and additionally rejects harness
 * namespaces, reserved plugin service keys, and replaceable core seam keys.
 * @param {string} key - candidate plugin service key.
 * @return {string} the trimmed, validated plugin service key.
 * @throws {CoreSeamCapabilityError} when the key is protected, reserved for the harness, or malformed.
 * @function assertPluginServiceKey
 * @category Registry
 */
export function assertPluginServiceKey(key: string): string {
  const normalized = assertRegistryServiceKey(key);
  const lower = normalized.toLowerCase();
  if (
    RESERVED_PLUGIN_SERVICE_KEYS.has(lower) ||
    lower.startsWith("harness-") ||
    isReplaceableSeamKey(normalized)
  ) {
    throw new CoreSeamCapabilityError(
      `Service key "${normalized}" is reserved for the harness and cannot be provided by a plugin`
    );
  }
  return normalized;
}

/**
 * @description Lists the core seam keys plugins are allowed to replace
 * @return {string[]} the allowed replaceable seam keys.
 * @function allowedSeamKeys
 */
export function allowedSeamKeys(): readonly ReplaceableSeamKey[] {
  return REPLACEABLE_SEAM_KEYS;
}

/**
 * @description Resolves the aliases for a seam capability or service key
 * @summary Returns both the capability key and its backing decaf service key so
 * scoping and replacement can match either form.
 * @param {string} key - seam capability key or service key.
 * @return {string[]} one or two matching key aliases.
 * @function serviceKeyAliases
 */
export function serviceKeyAliases(key: string): readonly string[] {
  if (isReplaceableSeamKey(key)) {
    return [key, REPLACEABLE_SEAM_SERVICE_KEYS[key]];
  }
  const reverse = REVERSE_SEAM_SERVICE_KEYS.get(key);
  return reverse ? [key, reverse] : [key];
}

/**
 * @description Normalizes a seam capability or service key to its service key
 * @param {string} key - seam capability key or service key.
 * @return {string} the backing decaf service key, or the trimmed input.
 * @function normalizeSeamServiceKey
 */
export function normalizeSeamServiceKey(key: string): string {
  const trimmed = typeof key === "string" ? key.trim() : "";
  if (isReplaceableSeamKey(trimmed)) {
    return REPLACEABLE_SEAM_SERVICE_KEYS[trimmed];
  }
  return trimmed;
}

/**
 * @description Error raised when a plugin attempts to replace a disallowed or
 * protected core seam
 * @class CoreSeamCapabilityError
 * @category Registry
 */
export class CoreSeamCapabilityError extends HarnessError {
  constructor(message: string) {
    super(message, "PluginCapabilityError", 403);
  }
}

/**
 * @description Validates that a key may be replaced by a plugin
 * @param {string} key - candidate seam key.
 * @return {ReplaceableSeamKey} the normalized allowed seam key.
 * @throws {CoreSeamCapabilityError} when the key is protected or unknown.
 * @function assertReplaceableSeamKey
 */
export function assertReplaceableSeamKey(key: string): ReplaceableSeamKey {
  const normalized = typeof key === "string" ? key.trim() : "";
  if (isReplaceableSeamKey(normalized)) return normalized;
  if (isProtectedSeamKey(normalized)) {
    throw new CoreSeamCapabilityError(
      `Core seam "${normalized}" is protected and cannot be replaced by a plugin`
    );
  }
  throw new CoreSeamCapabilityError(
    `Core seam "${normalized}" is not in the allowed replaceable seam set (${REPLACEABLE_SEAM_KEYS.join(
      ", "
    )})`
  );
}

/**
 * @description Creates a proxy that delegates every operation to a live resolver
 * @summary Used to expose a stable seam instance while the underlying
 * implementation can be swapped and restored at runtime.
 * @template T The proxied implementation object type.
 * @param {function(): T} resolve - returns the current target implementation.
 * @return {T} a proxy delegating property access, mutation, and introspection.
 * @function createDelegatingProxy
 */
export function createDelegatingProxy<T extends object>(
  resolve: () => T
): T {
  return new Proxy({} as T, {
    get: (_target, property) => {
      const current = resolve() as Record<PropertyKey, unknown>;
      const value = Reflect.get(current, property, current);
      return typeof value === "function" ? value.bind(current) : value;
    },
    set: (_target, property, value) => {
      const current = resolve() as Record<PropertyKey, unknown>;
      return Reflect.set(current, property, value, current);
    },
    has: (_target, property) =>
      property in (resolve() as Record<PropertyKey, unknown>),
    ownKeys: () => Reflect.ownKeys(resolve() as Record<PropertyKey, unknown>),
    getOwnPropertyDescriptor: (_target, property) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(
        resolve() as Record<PropertyKey, unknown>,
        property
      );
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
    getPrototypeOf: () => Reflect.getPrototypeOf(resolve()),
    deleteProperty: (_target, property) =>
      Reflect.deleteProperty(
        resolve() as Record<PropertyKey, unknown>,
        property
      ),
  });
}

/**
 * @description Stack-based core seam implementation
 * @summary Tracks replaced implementations in registration order; disposal
 * restores the previous implementation and notifies the change listener.
 * @template T The seam implementation object type.
 * @class ReplaceableService
 * @category Registry
 */
export class ReplaceableService<T extends object> implements CoreSeam<T> {
  private readonly stack: Array<CoreSeamEntry<T>> = [];
  private proxyInstance?: T;

  constructor(
    readonly key: string,
    readonly base: T,
    private readonly onChange?: CoreSeamChangeListener
  ) {}

/**
   * @description Returns the currently active seam implementation
   * @return {T} the most recent replacement, or the base implementation.
   * @method
   */
  current(): T {
    return this.stack.length
      ? this.stack[this.stack.length - 1].value
      : this.base;
  }

/**
   * @description Lists the active replacement stack entries
   * @return {ReadonlyArray<CoreSeamEntry<T>>} a shallow copy of the stack.
   * @method
   */
  entries(): ReadonlyArray<CoreSeamEntry<T>> {
    return [...this.stack];
  }

/**
   * @description Installs a seam replacement for an owning plugin
   * @param {T} next - replacement implementation object.
   * @param {string} owner - plugin identifier recorded with the replacement.
   * @return {function(): void} idempotent disposer restoring the previous implementation.
   * @method
   */
  replace(next: T, owner: string): () => void {
    if (
      next === null ||
      next === undefined ||
      (typeof next !== "object" && typeof next !== "function")
    ) {
      throw new HarnessError(
        `Cannot replace core seam "${this.key}" with an empty implementation`,
        "PluginCapabilityError",
        400
      );
    }
    const normalizedOwner =
      typeof owner === "string" && owner.trim().length
        ? owner.trim()
        : "unknown";
    const entry: CoreSeamEntry<T> = { owner: normalizedOwner, value: next };
    this.stack.push(entry);
    this.onChange?.({
      type: "replaced",
      key: this.key,
      owner: normalizedOwner,
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const index = this.stack.lastIndexOf(entry);
      if (index < 0) return;
      this.stack.splice(index, 1);
      this.onChange?.({
        type: "restored",
        key: this.key,
        owner: normalizedOwner,
      });
    };
  }

/**
   * @description Returns a stable delegating proxy for the seam
   * @return {T} a proxy that always forwards calls to {@link current}.
   * @method
   */
  proxy(): T {
    if (!this.proxyInstance) {
      this.proxyInstance = createDelegatingProxy(() => this.current());
    }
    return this.proxyInstance;
  }
}

/**
 * @description Swaps an injectable service definition instance with a proxy
 * @summary Temporarily routes the decaf injectable registry entry for
 * `serviceKey` through `proxy`, returning a disposer that restores the prior
 * instance. No-op when the registry entry does not exist.
 * @param {string} serviceKey - decaf service key to proxy.
 * @param {object} proxy - proxy instance to install.
 * @return {function(): void} idempotent disposer restoring the previous instance.
 * @function installInjectableServiceProxy
 */
export function installInjectableServiceProxy(
  serviceKey: string,
  proxy: object
): () => void {
  const key = typeof serviceKey === "string" ? serviceKey.trim() : "";
  if (!key) return () => undefined;
  try {
    const injectables = Injectables as unknown as {
      getRegistry?: () => {
        definition?: (name: string) => { instance?: unknown } | undefined;
      };
    };
    const registry = injectables.getRegistry?.();
    if (!registry) return () => undefined;
    const definition = registry.definition?.(key);
    if (!definition || typeof definition !== "object") return () => undefined;
    const previous = definition.instance;
    definition.instance = proxy;
    let restored = false;
    return () => {
      if (restored) return;
      restored = true;
      if (definition.instance === proxy) definition.instance = previous;
    };
  } catch {
    return () => undefined;
  }
}
