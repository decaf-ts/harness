/**
 * @description Structural secret-store surface handed to plugins
 * @summary The providers plugin creates and resolves provider credentials
 * through this seam without importing the harness package. Values are opaque
 * strings; the implementation is responsible for encryption at rest.
 * @interface ProviderSecretStoreLike
 * @category Credentials
 * @memberOf module:harness
 */
export interface ProviderSecretStoreLike {
  /**
   * Store or replace a named secret.
   * @param {string} name - the secret name.
   * @param {string} value - the non-empty secret value.
   * @returns {Promise<void>} resolves once the value is persisted.
   */
  store(name: string, value: string): Promise<void>;
  /**
   * Retrieve a named secret.
   * @param {string} name - the secret name.
   * @returns {Promise<string>} the stored value.
   */
  retrieve(name: string): Promise<string>;
  /**
   * Report whether a named secret exists.
   * @param {string} name - the secret name.
   * @returns {Promise<boolean>} true when the secret exists.
   */
  exists(name: string): Promise<boolean>;
  /**
   * Delete a named secret.
   * @param {string} name - the secret name.
   * @returns {Promise<void>} resolves when the secret is gone or was absent.
   */
  delete(name: string): Promise<void>;
}

/**
 * @description Explicit scope a request may carry for credential resolution.
 * @summary Mirrors the resource-scoping `BindingScope`: `projectId` and
 * `workspaceId` narrow the binding chain, while `organizationId` bounds the
 * tenant. Every field is optional; a resolver with no request scope falls back
 * to its process-wide default.
 * @interface LlmCredentialScope
 * @memberOf module:harness
 */
export interface LlmCredentialScope {
  /** Tenant that owns the bindings; defaults to the single organization. */
  organizationId?: string;
  /** Project whose scope (and assigned workspace) should be consulted. */
  projectId?: string;
  /** Workspace to consult explicitly, overriding the project's assignment. */
  workspaceId?: string;
}

/**
 * @description Resolves `${credential:...}` tokens for an LLM provider.
 * @summary `resolve`/`refresh` use the resolver's configured default scope.
 * Implementations that support request-scoped binding resolution also expose
 * `resolveScoped`/`refreshScoped`, which consult the project → workspace →
 * organization chain for one call. A resolver must never log or return a raw
 * secret outside the resolved value it returns to the provider.
 * @interface LlmCredentialResolver
 * @memberOf module:harness
 */
export interface LlmCredentialResolver {
  /**
   * Resolve every reference in a value using the resolver's default scope.
   * @param {string} value - value that may contain credential references.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  resolve(value: string, options?: unknown): Promise<string>;
  /**
   * Resolve under the default scope, forcing a secret refresh.
   * @param {string} value - value that may contain credential references.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references re-resolved.
   */
  refresh?(value: string, options?: unknown): Promise<string>;
  /**
   * Resolve a reference under an explicit request scope.
   * @param {string} value - value that may contain credential references.
   * @param {LlmCredentialScope} scope - project/workspace/organization scope.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  resolveScoped?(
    value: string,
    scope: LlmCredentialScope,
    options?: unknown
  ): Promise<string>;
  /**
   * Resolve under an explicit request scope, forcing secret refresh.
   * @param {string} value - value that may contain credential references.
   * @param {LlmCredentialScope} scope - project/workspace/organization scope.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  refreshScoped?(
    value: string,
    scope: LlmCredentialScope,
    options?: unknown
  ): Promise<string>;
  /**
   * Resolve references for one provider, rejecting a binding scoped to a
   * different provider.
   * @param {string} value - value that may contain credential references.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  resolveForProvider?(
    value: string,
    providerId: string,
    options?: unknown
  ): Promise<string>;
  /**
   * Resolve references for one provider, forcing a secret refresh.
   * @param {string} value - value that may contain credential references.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references re-resolved.
   */
  refreshForProvider?(
    value: string,
    providerId: string,
    options?: unknown
  ): Promise<string>;
  /**
   * Resolve references for one provider under an explicit request scope.
   * @param {string} value - value that may contain credential references.
   * @param {LlmCredentialScope} scope - project/workspace/organization scope.
   * @param {string} providerId - provider requesting the credential.
   * @param {unknown} [options] - provider-specific resolution options.
   * @returns {Promise<string>} the value with references substituted.
   */
  resolveScopedForProvider?(
    value: string,
    scope: LlmCredentialScope,
    providerId: string,
    options?: unknown
  ): Promise<string>;
}
