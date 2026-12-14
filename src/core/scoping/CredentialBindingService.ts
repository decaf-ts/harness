import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { ScopeError } from "./errors";
import {
  CredentialBinding,
  DEFAULT_ORGANIZATION_ID,
  type CreateCredentialBindingRequest,
  type CredentialBindingView,
  type UpdateCredentialBindingRequest,
} from "./models";
import {
  assertNoRawSecretValue,
  assertScopeTargetExists,
  normalizeScope,
  optionalScopeText,
  validateKey,
  validateSecretRef,
} from "./scope";
import {
  isReservedProviderSecretName,
  providerSecretName,
} from "./providerSecretNamespace";

/**
 * @description Persistence and validation for credential bindings.
 * @summary CRUD over `harness_credential_bindings`. A binding references a
 * secret through `secretRef` and never stores the resolved value. Bindings are
 * scoped to an organization, a project, or a workspace, and every query is
 * filtered by the organization so one tenant can never read another tenant's
 * binding.
 * @class CredentialBindingService
 * @extends Service
 * @category Scoping
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { CredentialBindingService } from "@decaf-ts/harness";
 *
 * const credentials = Service.get<CredentialBindingService>(
 *   "harness-credential-bindings"
 * );
 * const binding = await credentials.create("project", "project-1", {
 *   key: "OPENAI_API_KEY",
 *   secretRef: "secretRef:OPENAI_API_KEY",
 * });
 * ```
 */
@service("harness-credential-bindings")
export class CredentialBindingService extends Service {
  private persistence?: ModelService<CredentialBinding>;

  constructor() {
    super();
  }

  private repo(): ModelService<CredentialBinding> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        CredentialBinding,
        ModelService<CredentialBinding>
      >(CredentialBinding);
    }
    return this.persistence;
  }

  /**
   * @description List credential bindings inside one scope.
   * @param {string} scopeType - `organization`, `project`, or `workspace`.
   * @param {(string|undefined)} scopeId - identifier at that level; optional
   * only for organization scope.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<CredentialBindingView[]>} bindings sorted by key.
   * @throws {ScopeError} when the scope is invalid or its target does not exist.
   */
  async list(
    scopeType: string,
    scopeId: string | undefined,
    organizationId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView[]> {
    const scope = normalizeScope(scopeType, scopeId, organizationId);
    await assertScopeTargetExists(scope.scopeType, scope.scopeId);
    const rows = (await this.repo().select().execute(...args)) as CredentialBinding[];
    return rows
      .filter((row) => this.inScope(row, scope))
      .sort((left, right) => left.key.localeCompare(right.key))
      .map((row) => this.view(row));
  }

  /**
   * @description Read one credential binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<CredentialBindingView>} the binding.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when the id is unknown or the row
   * belongs to another organization.
   */
  async get(
    id: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView> {
    return this.view(await this.row(id, organizationId, ...args));
  }

  /**
   * @description Create a credential binding inside one scope.
   * @summary A `secretRef` in the reserved `HARNESS_PROVIDER_*` provider
   * credential namespace is accepted only when `provider` is non-empty and
   * derives that exact
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` owner name
   * as lossless uppercase hex of its UTF-8 bytes (no punctuation normalization
   * or character collapsing); otherwise the create is rejected with
   * `BINDING_REFERENCE_INVALID`.
   * @param {string} scopeType - `organization`, `project`, or `workspace`.
   * @param {(string|undefined)} scopeId - identifier at that level; optional
   * only for organization scope.
   * @param {CreateCredentialBindingRequest} request - key, secret reference,
   * and optional provider/description.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<CredentialBindingView>} the created binding.
   * @throws {ScopeError} when validation fails, the scope target is missing, or
   * the key already exists in the scope; `BINDING_REFERENCE_INVALID` when a
   * reserved provider-namespace secret is not owned by `provider`.
   */
  async create(
    scopeType: string,
    scopeId: string | undefined,
    request: CreateCredentialBindingRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView> {
    if (!request || typeof request !== "object") {
      throw new ScopeError(
        "SCOPE_INVALID",
        "A credential binding create request is required"
      );
    }
    const scope = normalizeScope(
      scopeType,
      scopeId,
      request.organizationId
    );
    await assertScopeTargetExists(scope.scopeType, scope.scopeId);
    const key = validateKey(request.key);
    await this.assertKeyFree(scope, key, undefined, ...args);
    const description = optionalScopeText(
      request.description,
      "description",
      2000
    );
    if (description) assertNoRawSecretValue(description, "description");
    const secretRef = validateSecretRef(request.secretRef);
    const provider = optionalScopeText(request.provider, "provider", 120);
    this.assertProviderSecretOwnership(secretRef, provider);
    const now = Date.now();
    const row = new CredentialBinding({
      id: randomUUID(),
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      organizationId: scope.organizationId,
      key,
      secretRef,
      provider,
      description,
      createdAt: now,
      updatedAt: now,
    });
    return this.view(await this.repo().create(row, ...args));
  }

  /**
   * @description Patch a credential binding's mutable fields.
   * @summary Omitted fields keep their current value; the binding's scope
   * never changes. The resulting `secretRef`/`provider` pair must still satisfy
   * the provider credential namespace rule: a `HARNESS_PROVIDER_*` secretRef is
   * accepted only when `provider` is non-empty and derives that exact
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` owner name
   * as lossless uppercase hex of its UTF-8 bytes (no punctuation normalization
   * or character collapsing), otherwise the update is rejected with
   * `BINDING_REFERENCE_INVALID`.
   * @param {string} id - binding id.
   * @param {UpdateCredentialBindingRequest} patch - fields to replace.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<CredentialBindingView>} the updated binding.
   * @throws {ScopeError} when the binding is missing, belongs to another
   * organization, a new key conflicts, or a supplied value is invalid;
   * `BINDING_REFERENCE_INVALID` when a reserved provider-namespace secret is
   * not owned by `provider`.
   */
  async update(
    id: string,
    patch: UpdateCredentialBindingRequest,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView> {
    const current = await this.row(id, organizationId, ...args);
    const key =
      patch.key === undefined ? current.key : validateKey(patch.key);
    if (key !== current.key) {
      await this.assertKeyFree(
        {
          scopeType: current.scopeType,
          scopeId: current.scopeId,
          organizationId: current.organizationId,
        },
        key,
        current.id,
        ...args
      );
    }
    const description =
      patch.description === undefined
        ? current.description
        : optionalScopeText(patch.description, "description", 2000);
    if (description) assertNoRawSecretValue(description, "description");
    const secretRef =
      patch.secretRef === undefined
        ? current.secretRef
        : validateSecretRef(patch.secretRef);
    const provider =
      patch.provider === undefined
        ? current.provider
        : optionalScopeText(patch.provider, "provider", 120);
    this.assertProviderSecretOwnership(secretRef, provider);
    const next = new CredentialBinding({
      ...current,
      key,
      secretRef,
      provider,
      description,
      updatedAt: Date.now(),
    });
    return this.view(await this.repo().update(next, ...args));
  }

  /**
   * @description Delete a credential binding.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ deleted: true }>} confirmation result.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when the id is unknown or the row
   * belongs to another organization.
   */
  async delete(
    id: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<{ deleted: true }> {
    const current = await this.row(id, organizationId, ...args);
    await this.repo().delete(current.id, ...args);
    return { deleted: true };
  }

  /**
   * @description Find one binding by exact scope and key without re-validating
   * the scope target.
   * @summary Used by the effective resolver once the scope chain is already
   * validated. The key comparison is case-insensitive.
   * @param {string} scopeType - scope level to match.
   * @param {string} scopeId - identifier at that level.
   * @param {string} organizationId - tenant to match.
   * @param {string} key - logical credential key.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(CredentialBindingView|undefined)>} the matching binding,
   * or `undefined` when none exists.
   */
  async findRow(
    scopeType: string,
    scopeId: string,
    organizationId: string,
    key: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView | undefined> {
    const normalizedKey = key.trim();
    if (!normalizedKey.length) return undefined;
    const rows = (await this.repo().select().execute(...args)) as CredentialBinding[];
    const row = rows.find(
      (candidate) =>
        candidate.scopeType === scopeType &&
        candidate.scopeId === scopeId &&
        candidate.organizationId === organizationId &&
        candidate.key.toLowerCase() === normalizedKey.toLowerCase()
    );
    return row ? this.view(row) : undefined;
  }

  /**
   * @description Read the raw persisted binding row by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<CredentialBinding>} the persisted row.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when the id is unknown or the row
   * belongs to another organization.
   */
  async row(
    id: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBinding> {
    const key = optionalScopeText(id, "credentialBindingId", 120);
    if (!key) {
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        "A credential binding id is required"
      );
    }
    let row: CredentialBinding;
    try {
      row = await this.repo().read(key, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new ScopeError(
          "BINDING_NOT_FOUND",
          `Credential binding "${key}" was not found`
        );
      }
      throw error instanceof ScopeError ? error : new ScopeError("BINDING_INVALID", error);
    }
    if (row.organizationId !== organizationId) {
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        `Credential binding "${key}" was not found`
      );
    }
    return row;
  }

  /**
   * @description Project a persisted row into the public binding view.
   * @param {CredentialBinding} row - persisted row.
   * @returns {CredentialBindingView} the plain view; `secretRef` stays a
   * reference token.
   */
  view(row: CredentialBinding): CredentialBindingView {
    return {
      id: row.id,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      organizationId: row.organizationId,
      key: row.key,
      secretRef: row.secretRef,
      provider: row.provider,
      description: row.description,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * @description Enforce provider ownership of reserved provider secrets.
   * @summary A secret whose name starts with `HARNESS_PROVIDER_` may be bound
   * only when `provider` is non-empty and derives that exact
   * `HARNESS_PROVIDER_<UPPERCASE_HEX_OF_UTF8_PROVIDER_ID>_API_KEY` owner name
   * as lossless uppercase hex of its UTF-8 bytes; an unset, blank, or any other
   * provider id is rejected so one provider cannot claim another provider's
   * credential.
   * @param {string} secretRef - secret reference token (`secretRef:NAME` or
   * `${credential:NAME}`).
   * @param {(string|undefined)} provider - provider id expected to own the secret.
   * @returns {void}
   * @throws {ScopeError} `BINDING_REFERENCE_INVALID` when the secret is in the
   * reserved provider namespace and not owned by `provider`.
   * @private
   */
  private assertProviderSecretOwnership(
    secretRef: string,
    provider: string | undefined
  ): void {
    const trimmed = secretRef.trim();
    const name = /^secretRef:/i.test(trimmed)
      ? trimmed.slice("secretRef:".length).trim()
      : trimmed.replace(/^\$\{credential:/i, "").replace(/\}$/, "").trim();
    if (!isReservedProviderSecretName(name)) return;
    const owner = provider?.trim();
    if (!owner || name.trim() !== providerSecretName(owner)) {
      throw new ScopeError(
        "BINDING_REFERENCE_INVALID",
        `Secret "${name}" is in the reserved provider credential namespace and can only be bound to its owning provider`
      );
    }
  }

  private inScope(
    row: CredentialBinding,
    scope: { scopeType: string; scopeId: string; organizationId: string }
  ): boolean {
    return (
      row.scopeType === scope.scopeType &&
      row.scopeId === scope.scopeId &&
      row.organizationId === scope.organizationId
    );
  }

  private async assertKeyFree(
    scope: { scopeType: string; scopeId: string; organizationId: string },
    key: string,
    ignoreId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const rows = (await this.repo().select().execute(...args)) as CredentialBinding[];
    const clash = rows.find(
      (row) =>
        row.id !== ignoreId &&
        this.inScope(row, scope) &&
        row.key.toLowerCase() === key.toLowerCase()
    );
    if (clash) {
      throw new ScopeError(
        "BINDING_CONFLICT",
        `Credential key "${key}" is already bound in the ${scope.scopeType} scope`
      );
    }
  }
}
