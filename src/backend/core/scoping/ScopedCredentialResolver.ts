import "reflect-metadata";
import {
  CredentialResolver,
  type CredentialReferenceStore,
  type SecretPayload,
} from "@decaf-ts/integrations/secrets";
import {
  extractCredentialReferences,
  type LlmCredentialResolver,
  type LlmCredentialScope,
} from "../credentials";
import { secretWriteCount } from "../credentials/secretWrites";
import { ScopeError } from "./errors";
import {
  DEFAULT_ORGANIZATION_ID,
  secretReferenceValue,
  type BindingScope,
  type EffectiveCredentialBinding,
} from "./models";
import {
  isReservedProviderSecretName,
  providerSecretName,
} from "./providerSecretNamespace";

/**
 * @description Lookup surface the scoped resolver needs from the
 * effective-binding engine.
 * @summary Kept as a narrow interface so the resolver can be wired against the
 * service, a test double, or another tenant-aware implementation.
 * @interface EffectiveCredentialSource
 * @memberOf module:harness
 */
export interface EffectiveCredentialSource {
  /**
   * @description Resolve the effective binding for a credential key.
   * @param {BindingScope} scope - selector that starts the scope chain.
   * @param {string} key - logical credential key.
   * @returns {Promise<EffectiveCredentialBinding>} the winning binding.
   * @throws {ScopeError} when no binding exists in the scope hierarchy.
   */
  resolveCredential(
    scope: BindingScope,
    key: string
  ): Promise<EffectiveCredentialBinding>;
}

/**
 * @description Resolves a stored secret reference to its value.
 * @summary The resolver only sees reference tokens; the concrete store owns
 * the actual secret lookup.
 * @interface SecretReferenceSource
 * @memberOf module:harness
 */
export interface SecretReferenceSource {
  /**
   * @description Resolve a reference to its secret value.
   * @param {string} value - reference token.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the resolved secret value.
   */
  resolve(value: string, options?: unknown): Promise<string>;
  /**
   * @description Re-fetch a reference, bypassing any cached value.
   * @param {string} value - reference token.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the refreshed secret value.
   */
  refresh?(value: string, options?: unknown): Promise<string>;
}

/**
 * @description Minimal secret store backed by the process environment.
 * @summary `retrieve(name)` returns `process.env[name]`; the value is never
 * logged. This is suitable for single-process deployments and tests, not for
 * a store that requires rotation or audit.
 * @class EnvironmentSecretStore
 * @implements {CredentialReferenceStore}
 * @category Scoping
 * @example
 * ```typescript
 *
 * const store = new EnvironmentSecretStore({ OPENAI_API_KEY: "sk-test" });
 * const value = await store.retrieve("OPENAI_API_KEY");
 * ```
 */
export class EnvironmentSecretStore implements CredentialReferenceStore {
  /**
   * @description Create a store over a process environment.
   * @param {NodeJS.ProcessEnv} [source] - environment to read; defaults to
   * `process.env`.
   */
  constructor(private readonly source: NodeJS.ProcessEnv = process.env) {}

  /**
   * @template T The secret payload type returned to the caller.
   * @description Read a secret from the environment by name.
   * @param {string} name - environment variable name.
   * @returns {Promise<T>} the environment value.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when the name is blank or has no
   * non-empty value.
   */
  async retrieve<T extends SecretPayload = SecretPayload>(
    name: string
  ): Promise<T> {
    const key = String(name ?? "").trim();
    const value = key ? this.source[key] : undefined;
    if (typeof value !== "string" || value.length === 0) {
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        `Secret "${key}" was not found in the environment`
      );
    }
    return value as T;
  }
}

/**
 * @description Validate provider ownership of a credential binding.
 * @summary Rejects a binding whose `secretRef` names a secret in the reserved
 * `HARNESS_PROVIDER_*` provider credential namespace unless the binding carries
 * a non-empty `provider` that derives that exact
 * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name as
 * lossless uppercase hex of its UTF-8 bytes; there is no fallback to the
 * requesting `providerId` for legacy empty-provider rows. When `providerId` is
 * supplied, a reserved-namespace binding must match it exactly, and a
 * non-reserved binding explicitly owned by a different provider
 * (case-insensitive) is also rejected.
 * @param {Object} binding - effective binding metadata with optional string
 * `provider` and `secretRef` fields.
 * @param {string} name - logical credential key requested.
 * @param {string} [providerId] - provider requesting the credential.
 * @returns {void}
 * @throws {ScopeError} `BINDING_INVALID` when the secret is in the reserved
 * provider namespace and not owned by its provider, or when the binding belongs
 * to another provider.
 */
function assertProviderBinding(
  binding: { provider?: string; secretRef?: string },
  name: string,
  providerId?: string
): void {
  const bound =
    typeof binding.provider === "string" ? binding.provider.trim() : "";
  const reference =
    typeof binding.secretRef === "string"
      ? secretReferenceValue(binding.secretRef)
      : "";
  const secretName = reference.startsWith("${credential:")
    ? reference.slice("${credential:".length, -1).trim()
    : name;
  if (isReservedProviderSecretName(secretName)) {
    if (!bound || secretName.trim() !== providerSecretName(bound)) {
      throw new ScopeError(
        "BINDING_INVALID",
        `Credential "${name}" references a secret in the reserved provider credential namespace that is not owned by its provider`
      );
    }
    if (providerId && bound !== providerId) {
      throw new ScopeError(
        "BINDING_INVALID",
        `Credential "${name}" is bound to a different provider`
      );
    }
  }
  if (!providerId) return;
  if (bound && bound.toLowerCase() !== providerId.toLowerCase()) {
    throw new ScopeError(
      "BINDING_INVALID",
      `Credential "${name}" is bound to a different provider`
    );
  }
}

function credentialToken(name: string): string {
  return `\${credential:${name}}`;
}

/**
 * The caching resolver of the factories below, replaced after every secret write: a value
 * cached, or being read, under the old secret is never served once the write has ended.
 */
class FreshAfterWriteResolver implements SecretReferenceSource {
  private inner?: CredentialResolver;
  private seen = 0;

  constructor(private readonly store: CredentialReferenceStore) {}

  resolve(value: string, options?: unknown): Promise<string> {
    return this.current((resolver) => resolver.resolve(value, options as never));
  }

  refresh(value: string, options?: unknown): Promise<string> {
    return this.current((resolver) => resolver.refresh(value, options as never));
  }

  private async current(read: (resolver: CredentialResolver) => Promise<string>): Promise<string> {
    for (;;) {
      const writes = secretWriteCount();
      if (!this.inner || writes !== this.seen) {
        this.inner = new CredentialResolver(this.store);
        this.seen = writes;
      }
      const value = await read(this.inner);
      if (writes === secretWriteCount()) return value;
    }
  }
}

/**
 * @description LLM credential resolver that consults scoped credential
 * bindings first.
 * @summary When a provider is configured with `${credential:KEY}`, the
 * resolver looks up the effective binding for `KEY` in the supplied scope
 * (project → workspace → organization) and only then hands the binding's
 * secret reference to the underlying secret resolver. The binding reference,
 * not the secret value, is what the scoping engine sees; the secret value is
 * confined to the underlying resolver and never logged here.
 * @class ScopedCredentialResolver
 * @implements {LlmCredentialResolver}
 * @category Scoping
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const resolver = new ScopedCredentialResolver(
 *   Service.get("harness-effective-bindings"),
 *   new EnvironmentSecretStore(),
 *   { projectId: "project-1" }
 * );
 * const apiKey = await resolver.resolve("${credential:OPENAI_API_KEY}");
 * ```
 */
export class ScopedCredentialResolver implements LlmCredentialResolver {
  /**
   * @description Create a scoped credential resolver.
   * @param {EffectiveCredentialSource} source - effective-binding lookup.
   * @param {SecretReferenceSource} secrets - resolver for the binding's secret
   * reference.
   * @param {BindingScope} [scope] - scope used for every lookup; defaults to
   * the single organization.
   */
  constructor(
    private readonly source: EffectiveCredentialSource,
    private readonly secrets: SecretReferenceSource,
    private readonly scope: BindingScope = {
      organizationId: DEFAULT_ORGANIZATION_ID,
    }
  ) {}

  /**
   * @description Resolve every `${credential:...}` reference in a value.
   * @param {string} value - value that may contain credential references.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references replaced; a value
   * without references is returned unchanged.
   * @throws {ScopeError} when a referenced key has no binding in scope, or
   * `BINDING_REFERENCE_UNRESOLVED` when a reference cannot be substituted.
   */
  async resolve(value: string, options?: unknown): Promise<string> {
    return this.resolveValue(value, options, false);
  }

  /**
   * @description Resolve references for one provider.
   * @summary A binding whose `provider` is set may only be used by that
   * provider; a mismatch fails closed instead of borrowing another provider's
   * credential. A binding whose `secretRef` is in the reserved
   * `HARNESS_PROVIDER_*` provider credential namespace must carry a non-empty
   * `provider` deriving the exact
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` name as
   * lossless uppercase hex of its UTF-8 bytes; an empty provider or a
   * non-owning provider fails closed with no fallback to the requesting
   * `providerId`, and the binding provider must match `providerId` exactly.
   * @param {string} value - value that may contain credential references.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   * @throws {ScopeError} `BINDING_INVALID` when a binding belongs to another
   * provider or references a reserved provider-namespace secret it does not
   * own, `BINDING_NOT_FOUND` when the key has no binding in scope.
   */
  async resolveForProvider(
    value: string,
    providerId: string,
    options?: unknown
  ): Promise<string> {
    return this.resolveValue(value, options, false, providerId);
  }

  /**
   * @description Resolve references for one provider, forcing a refresh.
   * @summary Applies the same provider-ownership and reserved
   * `HARNESS_PROVIDER_*` namespace checks as {@link resolveForProvider},
   * including the required non-empty binding provider deriving the exact
   * lossless hex name with no fallback to `providerId`, before refreshing each
   * referenced secret.
   * @param {string} value - value that may contain credential references.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references re-resolved.
   * @throws {ScopeError} `BINDING_INVALID` when a binding belongs to another
   * provider or references a reserved provider-namespace secret it does not
   * own, `BINDING_NOT_FOUND` when the key has no binding in scope.
   */
  async refreshForProvider(
    value: string,
    providerId: string,
    options?: unknown
  ): Promise<string> {
    return this.resolveValue(value, options, true, providerId);
  }

  /**
   * @description Resolve references, forcing the underlying store to refresh
   * each secret.
   * @param {string} value - value that may contain credential references.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with freshly resolved references.
   * @throws {ScopeError} when a referenced key has no binding in scope, or
   * `BINDING_REFERENCE_UNRESOLVED` when a reference cannot be substituted.
   */
  async refresh(value: string, options?: unknown): Promise<string> {
    return this.resolveValue(value, options, true);
  }

  private async resolveValue(
    value: string,
    options: unknown,
    force: boolean,
    providerId?: string
  ): Promise<string> {
    if (typeof value !== "string") return value;
    const references = extractCredentialReferences(value);
    if (references.length === 0) return value;
    let resolved = value;
    for (const name of references) {
      const effective = await this.source.resolveCredential(this.scope, name);
      assertProviderBinding(effective.binding, name, providerId);
      const secretRef = secretReferenceValue(effective.binding.secretRef);
      const secret =
        force && typeof this.secrets.refresh === "function"
          ? await this.secrets.refresh(secretRef, options)
          : await this.secrets.resolve(secretRef, options);
      resolved = resolved
        .split(credentialToken(name))
        .join(secret);
    }
    if (resolved.includes("${credential:")) {
      throw new ScopeError(
        "BINDING_REFERENCE_UNRESOLVED",
        "A credential reference could not be resolved"
      );
    }
    return resolved;
  }
}

/**
 * @description Build a scoped credential resolver backed by the process
 * environment.
 * @summary Convenience factory used at bootstrap: it wraps the effective
 * binding source with an {@link EnvironmentSecretStore} and the default scope.
 * @param {EffectiveCredentialSource} source - effective-binding lookup.
 * @param {BindingScope} [scope] - scope used for every lookup; defaults to the
 * single organization.
 * @param {NodeJS.ProcessEnv} [store] - environment that holds secret values;
 * defaults to `process.env`.
 * @returns {ScopedCredentialResolver} a resolver ready to hand to the LLM
 * configuration.
 * @function environmentScopedCredentialResolver
 * @memberOf module:harness
 */
export function environmentScopedCredentialResolver(
  source: EffectiveCredentialSource,
  scope: BindingScope = { organizationId: DEFAULT_ORGANIZATION_ID },
  store: NodeJS.ProcessEnv = process.env
): ScopedCredentialResolver {
  return new ScopedCredentialResolver(
    source,
    new FreshAfterWriteResolver(new EnvironmentSecretStore(store)),
    scope
  );
}

/**
 * @description Build a scoped credential resolver over an explicit secret store
 * @summary Unlike {@link environmentScopedCredentialResolver}, the backing store
 * may combine encrypted provider secrets with an environment fallback.
 * @param {EffectiveCredentialSource} source - effective-binding lookup.
 * @param {CredentialReferenceStore} store - secret reference store.
 * @param {BindingScope} [scope] - scope used for every lookup.
 * @returns {ScopedCredentialResolver} the resolver.
 * @function scopedCredentialResolver
 * @memberOf module:harness
 */
export function scopedCredentialResolver(
  source: EffectiveCredentialSource,
  store: CredentialReferenceStore,
  scope: BindingScope = { organizationId: DEFAULT_ORGANIZATION_ID }
): ScopedCredentialResolver {
  return new ScopedCredentialResolver(
    source,
    new FreshAfterWriteResolver(store),
    scope
  );
}

function isUnknownScope(error: unknown): boolean {
  return (
    error instanceof ScopeError && error.scopeCode === "SCOPE_NOT_FOUND"
  );
}

/**
 * @description LLM credential resolver that honors a per-request scope.
 * @summary Each call may name a project/workspace/organization scope through
 * {@link resolveScoped}/{@link refreshScoped}. The resolver then walks the
 * effective binding chain (project → workspace → organization) for that scope
 * only, reusing the same {@link EffectiveCredentialSource} and secret store as
 * the default resolver. When no request scope is supplied, or when the named
 * project/workspace is **unknown within the default tenant**, it delegates to
 * the fallback resolver registered by bootstrap, which is the default-org
 * resolver. A request that names a different tenant fails closed instead of
 * borrowing the default tenant's binding. A request that resolves a binding
 * whose secret cannot be read also fails closed: `BINDING_NOT_FOUND` is a
 * missing secret, not an unknown scope, so it is never retried against the
 * organization. The secret value is confined to the caller and never logged
 * here.
 * @class PerRequestScopedCredentialResolver
 * @implements {LlmCredentialResolver}
 * @category Scoping
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const effective = Service.get("harness-effective-bindings");
 * const resolver = environmentPerRequestScopedCredentialResolver(
 *   effective,
 *   environmentScopedCredentialResolver(effective)
 * );
 * const key = await resolver.resolveScoped(
 *   "${credential:OPENAI_API_KEY}",
 *   { projectId: "project-1" }
 * );
 * ```
 */
export class PerRequestScopedCredentialResolver
  implements LlmCredentialResolver
{
  /**
   * @description Create a request-scoped credential resolver.
   * @param {EffectiveCredentialSource} source - effective-binding lookup.
   * @param {SecretReferenceSource} secrets - resolver for a binding's secret
   * reference.
   * @param {LlmCredentialResolver} fallback - default-scope resolver used when
   * a request carries no scope or the scoped lookup is unresolved.
   * @param {BindingScope} [defaultScope] - organization scope merged under an
   * explicit request scope; defaults to the single organization.
   */
  constructor(
    private readonly source: EffectiveCredentialSource,
    private readonly secrets: SecretReferenceSource,
    private readonly fallback: LlmCredentialResolver,
    private readonly defaultScope: BindingScope = {
      organizationId: DEFAULT_ORGANIZATION_ID,
    }
  ) {}

  /**
   * @description Resolve references with the default scope.
   * @param {string} value - value that may contain credential references.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  async resolve(value: string, options?: unknown): Promise<string> {
    return this.run(value, undefined, options, false);
  }

  /**
   * @description Resolve references for one provider with the default scope.
   * @summary Delegates to the default-scope path with the requesting provider,
   * so the provider-ownership check and the reserved `HARNESS_PROVIDER_*`
   * credential namespace guard reject bindings that do not belong to or are
   * not owned by `providerId`.
   * @param {string} value - value that may contain credential references.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   * @throws {ScopeError} `BINDING_INVALID` when a binding belongs to another
   * provider or references a reserved provider-namespace secret it does not
   * own, `BINDING_NOT_FOUND` when the key has no binding in scope.
   */
  async resolveForProvider(
    value: string,
    providerId: string,
    options?: unknown
  ): Promise<string> {
    return this.run(value, undefined, options, false, providerId);
  }

  /**
   * @description Resolve references for one provider, forcing a refresh.
   * @summary Applies the same provider-ownership and reserved
   * `HARNESS_PROVIDER_*` namespace checks as {@link resolveForProvider},
   * including the required non-empty binding provider deriving the exact
   * lossless hex name with no fallback to `providerId`, before refreshing each
   * referenced secret.
   * @param {string} value - value that may contain credential references.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references re-resolved.
   * @throws {ScopeError} `BINDING_INVALID` when a binding belongs to another
   * provider or references a reserved provider-namespace secret it does not
   * own, `BINDING_NOT_FOUND` when the key has no binding in scope.
   */
  async refreshForProvider(
    value: string,
    providerId: string,
    options?: unknown
  ): Promise<string> {
    return this.run(value, undefined, options, true, providerId);
  }

  /**
   * @description Resolve references with the default scope, refreshing secrets.
   * @param {string} value - value that may contain credential references.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references re-resolved.
   */
  async refresh(value: string, options?: unknown): Promise<string> {
    return this.run(value, undefined, options, true);
  }

  /**
   * @description Resolve references for one request scope.
   * @param {string} value - value that may contain credential references.
   * @param {LlmCredentialScope} scope - project/workspace/organization scope.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  async resolveScoped(
    value: string,
    scope: LlmCredentialScope,
    options?: unknown
  ): Promise<string> {
    return this.run(value, scope, options, false);
  }

  /**
   * @description Resolve references for one request scope, refreshing secrets.
   * @param {string} value - value that may contain credential references.
   * @param {LlmCredentialScope} scope - project/workspace/organization scope.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references re-resolved.
   */
  async refreshScoped(
    value: string,
    scope: LlmCredentialScope,
    options?: unknown
  ): Promise<string> {
    return this.run(value, scope, options, true);
  }

  /**
   * @description Resolve references for one provider under a request scope.
   * @summary Enforces the provider-ownership check and the reserved
   * `HARNESS_PROVIDER_*` credential namespace guard for `providerId`.
   * @param {string} value - value that may contain credential references.
   * @param {LlmCredentialScope} scope - project/workspace/organization scope.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   * @throws {ScopeError} `BINDING_INVALID` when a binding belongs to another
   * provider or references a reserved provider-namespace secret it does not
   * own, `BINDING_NOT_FOUND` when the key has no binding in scope.
   */
  async resolveScopedForProvider(
    value: string,
    scope: LlmCredentialScope,
    providerId: string,
    options?: unknown
  ): Promise<string> {
    return this.run(value, scope, options, false, providerId);
  }

  private async run(
    value: string,
    scope: LlmCredentialScope | undefined,
    options: unknown,
    force: boolean,
    providerId?: string
  ): Promise<string> {
    if (!scope) return this.fallbackResolve(value, options, force, providerId);
    const resolver = new ScopedCredentialResolver(
      this.source,
      this.secrets,
      { ...this.defaultScope, ...scope }
    );
    try {
      if (providerId) {
        if (force && typeof resolver.refreshForProvider === "function") {
          return await resolver.refreshForProvider(value, providerId, options);
        }
        if (typeof resolver.resolveForProvider === "function") {
          return await resolver.resolveForProvider(value, providerId, options);
        }
      }
      return force && typeof resolver.refresh === "function"
        ? await resolver.refresh(value, options)
        : await resolver.resolve(value, options);
    } catch (error: unknown) {
      if (isUnknownScope(error) && this.canFallback(scope)) {
        return this.fallbackResolve(value, options, force, providerId);
      }
      throw error;
    }
  }

  /**
   * @description Whether an unresolved request may fall back to the default.
   * @summary Falling back is only safe inside one tenant: when the request
   * names a different organization than the default resolver, an unresolved
   * scoped lookup fails closed instead of borrowing the default tenant's
   * binding. This keeps multi-tenant isolation intact once requests carry their
   * own organization.
   * @param {LlmCredentialScope} scope - the request scope.
   * @returns {boolean} true when the fallback resolver targets the same tenant.
   * @private
   */
  private canFallback(scope: LlmCredentialScope): boolean {
    const fallbackOrg =
      this.defaultScope.organizationId?.trim() || DEFAULT_ORGANIZATION_ID;
    const requestOrg =
      scope.organizationId?.trim() || fallbackOrg;
    return requestOrg === fallbackOrg;
  }

  private async fallbackResolve(
    value: string,
    options: unknown,
    force: boolean,
    providerId?: string
  ): Promise<string> {
    if (providerId) {
      if (force && typeof this.fallback.refreshForProvider === "function") {
        return this.fallback.refreshForProvider(value, providerId, options);
      }
      if (typeof this.fallback.resolveForProvider === "function") {
        return this.fallback.resolveForProvider(value, providerId, options);
      }
    }
    if (force && typeof this.fallback.refresh === "function") {
      return this.fallback.refresh(value, options);
    }
    return this.fallback.resolve(value, options);
  }
}

/**
 * @description Build a per-request scoped resolver backed by the process
 * environment.
 * @summary Convenience factory used at bootstrap: it connects the effective
 * binding source to an {@link EnvironmentSecretStore} and a default-org
 * resolver that is consulted whenever a request carries no scope or the scoped
 * lookup is unresolved.
 * @param {EffectiveCredentialSource} source - effective-binding lookup.
 * @param {LlmCredentialResolver} fallback - default-org resolver.
 * @param {BindingScope} [defaultScope] - organization scope merged under an
 * explicit request scope; defaults to the single organization.
 * @param {NodeJS.ProcessEnv} [store] - environment that holds secret values;
 * defaults to `process.env`.
 * @returns {PerRequestScopedCredentialResolver} a resolver ready to hand to the
 * LLM configuration.
 * @function environmentPerRequestScopedCredentialResolver
 * @memberOf module:harness
 */
export function environmentPerRequestScopedCredentialResolver(
  source: EffectiveCredentialSource,
  fallback: LlmCredentialResolver,
  defaultScope: BindingScope = { organizationId: DEFAULT_ORGANIZATION_ID },
  store: NodeJS.ProcessEnv = process.env
): PerRequestScopedCredentialResolver {
  return new PerRequestScopedCredentialResolver(
    source,
    new FreshAfterWriteResolver(new EnvironmentSecretStore(store)),
    fallback,
    defaultScope
  );
}

/**
 * @description Build a per-request scoped resolver over an explicit secret store
 * @param {EffectiveCredentialSource} source - effective-binding lookup.
 * @param {LlmCredentialResolver} fallback - default-org resolver.
 * @param {CredentialReferenceStore} store - secret reference store.
 * @param {BindingScope} [defaultScope] - organization scope merged under a request scope.
 * @returns {PerRequestScopedCredentialResolver} the resolver.
 * @function perRequestScopedCredentialResolver
 * @memberOf module:harness
 */
export function perRequestScopedCredentialResolver(
  source: EffectiveCredentialSource,
  fallback: LlmCredentialResolver,
  store: CredentialReferenceStore,
  defaultScope: BindingScope = { organizationId: DEFAULT_ORGANIZATION_ID }
): PerRequestScopedCredentialResolver {
  return new PerRequestScopedCredentialResolver(
    source,
    new FreshAfterWriteResolver(store),
    fallback,
    defaultScope
  );
}
