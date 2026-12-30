import { HarnessError } from "../../shared/errors";
import type { HarnessRegistry } from "../core/registry/HarnessRegistry";
import { serviceKeyAliases } from "../core/registry/ReplaceableService";

/**
 * Logical plugin service scoping. Scoping applies to services resolved through
 * `BundleContext`/`HarnessRegistry`; decaf `@service` singletons that are not
 * routed through the registry remain process-global. Logical scopes are NOT
 * security isolation.
 */
export interface ServiceScope {
  readonly parent?: ServiceScope;
  readonly bindings: ReadonlyMap<string, unknown>;
  readonly isolated: ReadonlySet<string>;
  resolve<T>(key: string): T;
  extend(overrides: Readonly<Record<string, unknown>>): ServiceScope;
  isolate(keys: readonly string[]): ServiceScope;
}

/**
 * @description Builds the forbidden error raised for an isolated service lookup
 * @param {string} key - service key that was isolated.
 * @return {HarnessError} a 403 `ServiceIsolationError`.
 * @function serviceIsolationError
 */
export function serviceIsolationError(key: string): HarnessError {
  return new HarnessError(
    `Service "${key}" is isolated in this scope`,
    "ServiceIsolationError",
    403
  );
}

/**
 * @description Tests whether a service key is isolated in a scope or its ancestors
 * @param {ServiceScope} scope - scope to inspect.
 * @param {string} key - service key, matched with capability aliases.
 * @return {boolean} true when the key or one of its aliases is isolated.
 * @function isServiceIsolated
 */
export function isServiceIsolated(scope: ServiceScope, key: string): boolean {
  const aliases = serviceKeyAliases(key);
  if (aliases.some((alias) => scope.isolated.has(alias))) return true;
  return scope.parent ? isServiceIsolated(scope.parent, key) : false;
}

/**
 * @description Scoped service resolver used by plugin bundle contexts
 * @summary Binds per-scope overrides and isolated keys on top of a parent
 * scope, falling back to the shared {@link HarnessRegistry} at the root.
 * @class PluginServiceScope
 * @category Plugins
 */
export class PluginServiceScope implements ServiceScope {
  constructor(
    private readonly registry: HarnessRegistry,
    readonly parent?: ServiceScope,
    readonly bindings: ReadonlyMap<string, unknown> = new Map<string, unknown>(),
    readonly isolated: ReadonlySet<string> = new Set<string>()
  ) {}

  /**
   * @description Resolves a service through bindings, isolation checks, then parent scope
   * @template T The resolved service type.
   * @param {string} key - service key or capability alias to resolve.
   * @return {T} the bound or registry service instance.
   * @throws {HarnessError} when the key is isolated or unavailable.
   * @method resolve
   */
  resolve<T>(key: string): T {
    const name = typeof key === "string" ? key.trim() : "";
    if (!name) {
      throw new HarnessError(
        'Service "" is not available',
        "ServiceUnavailableError",
        503
      );
    }
    const aliases = serviceKeyAliases(name);
    for (const alias of aliases) {
      if (this.bindings.has(alias)) return this.bindings.get(alias) as T;
    }
    if (aliases.some((alias) => this.isolated.has(alias))) {
      throw serviceIsolationError(name);
    }
    return this.parent
      ? this.parent.resolve<T>(name)
      : this.registry.resolveService<T>(name);
  }

  /**
   * @description Creates a child scope with additional service bindings
   * @param {Readonly<Record<string, unknown>>} overrides - service key overrides.
   * @return {ServiceScope} a new child scope inheriting this scope.
   * @method extend
   */
  extend(overrides: Readonly<Record<string, unknown>>): ServiceScope {
    return new PluginServiceScope(
      this.registry,
      this,
      new Map(Object.entries(overrides ?? {})),
      new Set<string>()
    );
  }

  /**
   * @description Creates a child scope that hides the named parent services
   * @param {string[]} keys - service keys to isolate.
   * @return {ServiceScope} a new child scope rejecting lookups for `keys`.
   * @method isolate
   */
  isolate(keys: readonly string[]): ServiceScope {
    const isolated = new Set<string>();
    for (const key of keys ?? []) {
      if (typeof key !== "string") continue;
      const trimmed = key.trim();
      if (trimmed) isolated.add(trimmed);
    }
    return new PluginServiceScope(
      this.registry,
      this,
      new Map<string, unknown>(),
      isolated
    );
  }
}
