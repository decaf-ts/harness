import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { ProjectService } from "../project/ProjectService";
import type { CredentialBindingService } from "./CredentialBindingService";
import { ScopeError } from "./errors";
import {
  IntegrationBinding,
  DEFAULT_ORGANIZATION_ID,
  type BindingScopeRef,
  type CreateIntegrationBindingRequest,
  type IntegrationBindingView,
  type UpdateIntegrationBindingRequest,
} from "./models";
import {
  assertNoRawSecretValue,
  assertScopeTargetExists,
  normalizeScope,
  optionalScopeText,
  validateConfig,
  validateProvider,
} from "./scope";

/**
 * @description Persistence and validation for integration bindings.
 * @summary CRUD over `harness_integration_bindings`. A binding records a
 * provider, its non-secret configuration, and an optional credential binding
 * reference. Every query is filtered by organization, and a referenced
 * credential must sit in the same scope or an ancestor scope so a tenant can
 * never link another tenant's secret.
 * @class IntegrationBindingService
 * @extends Service
 * @category Scoping
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { IntegrationBindingService } from "@decaf-ts/harness";
 *
 * const integrations = Service.get<IntegrationBindingService>(
 *   "harness-integration-bindings"
 * );
 * const binding = await integrations.create("workspace", "workspace-1", {
 *   provider: "jira",
 *   config: { projectKey: "SAA" },
 * });
 * ```
 */
@service("harness-integration-bindings")
export class IntegrationBindingService extends Service {
  private persistence?: ModelService<IntegrationBinding>;

  constructor() {
    super();
  }

  private repo(): ModelService<IntegrationBinding> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        IntegrationBinding,
        ModelService<IntegrationBinding>
      >(IntegrationBinding);
    }
    return this.persistence;
  }

  private credentials(): CredentialBindingService {
    return Service.get<CredentialBindingService>("harness-credential-bindings");
  }

  private projects(): ProjectService {
    return Service.get<ProjectService>("harness-projects");
  }

  /**
   * @description List integration bindings inside one scope.
   * @param {string} scopeType - `organization`, `project`, or `workspace`.
   * @param {(string|undefined)} scopeId - identifier at that level; optional
   * only for organization scope.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IntegrationBindingView[]>} bindings sorted by provider.
   * @throws {ScopeError} when the scope is invalid or its target does not exist.
   */
  async list(
    scopeType: string,
    scopeId: string | undefined,
    organizationId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView[]> {
    const scope = normalizeScope(scopeType, scopeId, organizationId);
    await assertScopeTargetExists(scope.scopeType, scope.scopeId);
    const rows = (await this.repo().select().execute(...args)) as IntegrationBinding[];
    return rows
      .filter((row) => this.inScope(row, scope))
      .sort((left, right) => left.provider.localeCompare(right.provider))
      .map((row) => this.view(row));
  }

  /**
   * @description Read one integration binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IntegrationBindingView>} the binding.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when the id is unknown or the row
   * belongs to another organization.
   */
  async get(
    id: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView> {
    return this.view(await this.row(id, organizationId, ...args));
  }

  /**
   * @description Create an integration binding inside one scope.
   * @param {string} scopeType - `organization`, `project`, or `workspace`.
   * @param {(string|undefined)} scopeId - identifier at that level; optional
   * only for organization scope.
   * @param {CreateIntegrationBindingRequest} request - provider, non-secret
   * config, and optional credential binding reference.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IntegrationBindingView>} the created binding.
   * @throws {ScopeError} when validation fails, the scope target or referenced
   * credential is missing, or the provider already exists in the scope.
   */
  async create(
    scopeType: string,
    scopeId: string | undefined,
    request: CreateIntegrationBindingRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView> {
    if (!request || typeof request !== "object") {
      throw new ScopeError(
        "SCOPE_INVALID",
        "An integration binding create request is required"
      );
    }
    const scope = normalizeScope(
      scopeType,
      scopeId,
      request.organizationId
    );
    await assertScopeTargetExists(scope.scopeType, scope.scopeId);
    const provider = validateProvider(request.provider);
    await this.assertProviderFree(scope, provider, undefined, ...args);
    const credentialBindingId = optionalScopeText(
      request.credentialBindingId,
      "credentialBindingId",
      120
    );
    if (credentialBindingId) {
      await this.assertCredentialUsable(credentialBindingId, scope, ...args);
    }
    const description = optionalScopeText(
      request.description,
      "description",
      2000
    );
    if (description) assertNoRawSecretValue(description, "description");
    const now = Date.now();
    const row = new IntegrationBinding({
      id: randomUUID(),
      scopeType: scope.scopeType,
      scopeId: scope.scopeId,
      organizationId: scope.organizationId,
      provider,
      config: validateConfig(request.config),
      credentialBindingId,
      description,
      enabled: request.enabled === undefined ? true : !!request.enabled,
      createdAt: now,
      updatedAt: now,
    });
    return this.view(await this.repo().create(row, ...args));
  }

  /**
   * @description Patch an integration binding's mutable fields.
   * @summary Omitted fields keep their current value; the binding's scope
   * never changes.
   * @param {string} id - binding id.
   * @param {UpdateIntegrationBindingRequest} patch - fields to replace.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IntegrationBindingView>} the updated binding.
   * @throws {ScopeError} when the binding is missing, belongs to another
   * organization, a new provider conflicts, or a referenced credential is
   * outside the scope hierarchy.
   */
  async update(
    id: string,
    patch: UpdateIntegrationBindingRequest,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView> {
    const current = await this.row(id, organizationId, ...args);
    const scope: BindingScopeRef = {
      scopeType: current.scopeType,
      scopeId: current.scopeId,
      organizationId: current.organizationId,
    };
    const provider =
      patch.provider === undefined
        ? current.provider
        : validateProvider(patch.provider);
    if (provider !== current.provider) {
      await this.assertProviderFree(scope, provider, current.id, ...args);
    }
    const credentialBindingId =
      patch.credentialBindingId === undefined
        ? current.credentialBindingId
        : optionalScopeText(
            patch.credentialBindingId,
            "credentialBindingId",
            120
          );
    if (
      credentialBindingId &&
      credentialBindingId !== current.credentialBindingId
    ) {
      await this.assertCredentialUsable(credentialBindingId, scope, ...args);
    }
    const description =
      patch.description === undefined
        ? current.description
        : optionalScopeText(patch.description, "description", 2000);
    if (description) assertNoRawSecretValue(description, "description");
    const next = new IntegrationBinding({
      ...current,
      provider,
      config:
        patch.config === undefined
          ? current.config
          : validateConfig(patch.config),
      credentialBindingId,
      description,
      enabled:
        patch.enabled === undefined ? current.enabled : !!patch.enabled,
      updatedAt: Date.now(),
    });
    return this.view(await this.repo().update(next, ...args));
  }

  /**
   * @description Delete an integration binding.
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
   * @description Find one integration binding by exact scope and provider.
   * @summary The provider comparison is case-insensitive. Bindings with
   * `enabled: false` are skipped, so the effective resolver never selects a
   * disabled integration. Used by the effective resolver once the scope chain
   * is validated.
   * @param {string} scopeType - scope level to match.
   * @param {string} scopeId - identifier at that level.
   * @param {string} organizationId - tenant to match.
   * @param {string} provider - provider identifier.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(IntegrationBindingView|undefined)>} the matching enabled
   * binding, or `undefined` when none exists.
   */
  async findRow(
    scopeType: string,
    scopeId: string,
    organizationId: string,
    provider: string,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView | undefined> {
    const normalizedProvider = provider.trim().toLowerCase();
    if (!normalizedProvider.length) return undefined;
    const rows = (await this.repo().select().execute(...args)) as IntegrationBinding[];
    const row = rows.find(
      (candidate) =>
        candidate.enabled !== false &&
        candidate.scopeType === scopeType &&
        candidate.scopeId === scopeId &&
        candidate.organizationId === organizationId &&
        candidate.provider.toLowerCase() === normalizedProvider
    );
    return row ? this.view(row) : undefined;
  }

  /**
   * @description Read the raw persisted integration binding row by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id; defaults to
   * {@link DEFAULT_ORGANIZATION_ID}. A row that belongs to another organization
   * is reported as not found.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IntegrationBinding>} the persisted row.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when the id is unknown or the row
   * belongs to another organization.
   */
  async row(
    id: string,
    organizationId: string = DEFAULT_ORGANIZATION_ID,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBinding> {
    const key = optionalScopeText(id, "integrationBindingId", 120);
    if (!key) {
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        "An integration binding id is required"
      );
    }
    let row: IntegrationBinding;
    try {
      row = await this.repo().read(key, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new ScopeError(
          "BINDING_NOT_FOUND",
          `Integration binding "${key}" was not found`
        );
      }
      throw error instanceof ScopeError ? error : new ScopeError("BINDING_INVALID", error);
    }
    if (row.organizationId !== organizationId) {
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        `Integration binding "${key}" was not found`
      );
    }
    return row;
  }

  /**
   * @description Project a persisted row into the public binding view.
   * @param {IntegrationBinding} row - persisted row.
   * @returns {IntegrationBindingView} the plain view with non-secret config only.
   */
  view(row: IntegrationBinding): IntegrationBindingView {
    return {
      id: row.id,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      organizationId: row.organizationId,
      provider: row.provider,
      config: row.config ?? {},
      credentialBindingId: row.credentialBindingId,
      description: row.description,
      enabled: row.enabled !== false,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private inScope(
    row: IntegrationBinding,
    scope: { scopeType: string; scopeId: string; organizationId: string }
  ): boolean {
    return (
      row.scopeType === scope.scopeType &&
      row.scopeId === scope.scopeId &&
      row.organizationId === scope.organizationId
    );
  }

  private async assertProviderFree(
    scope: { scopeType: string; scopeId: string; organizationId: string },
    provider: string,
    ignoreId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const rows = (await this.repo().select().execute(...args)) as IntegrationBinding[];
    const clash = rows.find(
      (row) =>
        row.id !== ignoreId &&
        this.inScope(row, scope) &&
        row.provider.toLowerCase() === provider.toLowerCase()
    );
    if (clash) {
      throw new ScopeError(
        "BINDING_CONFLICT",
        `Integration "${provider}" is already bound in the ${scope.scopeType} scope`
      );
    }
  }

  private async assertCredentialUsable(
    credentialBindingId: string,
    scope: BindingScopeRef,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const credential = await this.credentials().get(
      credentialBindingId,
      scope.organizationId,
      ...args
    );
    if (
      credential.scopeType === "organization" &&
      credential.scopeId === scope.organizationId
    ) {
      return;
    }
    if (
      credential.scopeType === scope.scopeType &&
      credential.scopeId === scope.scopeId
    ) {
      return;
    }
    if (scope.scopeType === "project" && credential.scopeType === "workspace") {
      const project = await this.projects().get(scope.scopeId, ...args);
      if (project.workspaceId === credential.scopeId) return;
    }
    throw new ScopeError(
      "SCOPE_FORBIDDEN",
      `Credential binding "${credentialBindingId}" is outside the integration's scope hierarchy`
    );
  }
}
