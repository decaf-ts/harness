import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { ProjectService } from "../project/ProjectService";
import type { WorkspaceRegistry } from "../workspace/WorkspaceRegistry";
import type { CredentialBindingService } from "./CredentialBindingService";
import { ScopeError } from "./errors";
import type { IntegrationBindingService } from "./IntegrationBindingService";
import {
  type BindingScope,
  type BindingScopeRef,
  type CredentialBindingView,
  type EffectiveCredentialBinding,
  type EffectiveIntegrationBinding,
  type IntegrationBindingView,
} from "./models";
import { normalizeOrganizationId, scopeText } from "./scope";

/**
 * @description Resolve credentials and integrations through the scope
 * hierarchy.
 * @summary Precedence is **project → workspace → organization**: the most
 * specific binding wins, then the project's assigned workspace, then the
 * organization. Every lookup is filtered by `organizationId`, so a tenant can
 * never fall back onto another tenant's binding. Results carry binding metadata
 * only; no secret value is ever resolved or logged here.
 * @class EffectiveBindingResolver
 * @extends Service
 * @category Scoping
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const effective = Service.get<EffectiveBindingResolver>(
 *   "harness-effective-bindings"
 * );
 * const resolved = await effective.resolveCredential(
 *   { projectId: "project-1" },
 *   "OPENAI_API_KEY"
 * );
 * console.log(resolved.effectiveScope, resolved.binding.secretRef);
 * ```
 */
@service("harness-effective-bindings")
export class EffectiveBindingResolver extends Service {
  constructor() {
    super();
  }

  private credentials(): CredentialBindingService {
    return Service.get<CredentialBindingService>("harness-credential-bindings");
  }

  private integrations(): IntegrationBindingService {
    return Service.get<IntegrationBindingService>("harness-integration-bindings");
  }

  private projects(): ProjectService {
    return Service.get<ProjectService>("harness-projects");
  }

  private workspaces(): WorkspaceRegistry {
    return Service.get<WorkspaceRegistry>("harness-workspace-registry");
  }

  /**
   * @description Build the ordered scope chain for a selector.
   * @summary The chain is project, then workspace, then organization. The
   * project's assigned workspace is used unless the caller explicitly names a
   * workspace. With a `workspaceId` and no `projectId`, the folder's project is
   * asked first through `projectOf`; a failure of that lookup leaves the chain
   * as without it. Every entry carries the same organization id.
   * @param {BindingScope} [scope] - project, workspace, and/or organization
   * selector.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BindingScopeRef[]>} the chain in precedence order.
   * @throws {ScopeError} `SCOPE_NOT_FOUND` when the named project or workspace
   * does not exist.
   */
  async scopeChain(
    scope: BindingScope = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BindingScopeRef[]> {
    const organizationId = normalizeOrganizationId(scope.organizationId);
    const chain: BindingScopeRef[] = [];
    let workspaceId = scope.workspaceId?.trim() || undefined;
    if (scope.projectId?.trim()) {
      const projectId = scopeText(scope.projectId, "projectId", 120);
      let project;
      try {
        project = await this.projects().get(projectId, ...args);
      } catch (error: unknown) {
        if (error instanceof ScopeError) throw error;
        throw new ScopeError(
          "SCOPE_NOT_FOUND",
          `Project "${projectId}" was not found`
        );
      }
      chain.push({ scopeType: "project", scopeId: projectId, organizationId });
      if (!workspaceId && project.workspaceId) workspaceId = project.workspaceId;
    }
    if (!scope.projectId?.trim() && workspaceId) {
      try {
        const projectId = await this.projects().projectOf(
          { workspaceId },
          ...args
        );
        if (projectId) {
          chain.push({
            scopeType: "project",
            scopeId: projectId,
            organizationId,
          });
        }
      } catch {
        // A question that fails leaves the chain as without it.
      }
    }
    if (workspaceId) {
      const workspace = await this.workspaces().get(workspaceId, ...args);
      if (!workspace) {
        throw new ScopeError(
          "SCOPE_NOT_FOUND",
          `Workspace "${workspaceId}" was not found`
        );
      }
      chain.push({
        scopeType: "workspace",
        scopeId: workspaceId,
        organizationId,
      });
    }
    chain.push({
      scopeType: "organization",
      scopeId: organizationId,
      organizationId,
    });
    return chain;
  }

  /**
   * @description Resolve the effective credential binding for a key.
   * @param {BindingScope} scope - selector that starts the scope chain.
   * @param {string} key - logical credential key.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<EffectiveCredentialBinding>} the winning binding, its
   * effective scope, and the source id.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when no level supplies the key;
   * `SCOPE_NOT_FOUND` when a named project or workspace is missing.
   */
  async resolveCredential(
    scope: BindingScope,
    key: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveCredentialBinding> {
    const normalizedKey = scopeText(key, "key", 120);
    const chain = await this.scopeChain(scope, ...args);
    for (const entry of chain) {
      const binding = await this.credentials().findRow(
        entry.scopeType,
        entry.scopeId,
        entry.organizationId,
        normalizedKey,
        ...args
      );
      if (binding) {
        return {
          binding,
          effectiveScope: entry.scopeType,
          sourceId: entry.scopeId,
        };
      }
    }
    throw new ScopeError(
      "BINDING_NOT_FOUND",
      `No credential binding "${normalizedKey}" was found in the project, workspace, or organization scope`
    );
  }

  /**
   * @description Resolve the effective integration binding for a provider.
   * @param {BindingScope} scope - selector that starts the scope chain.
   * @param {string} provider - provider identifier.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<(EffectiveIntegrationBinding|undefined)>} the winning
   * binding (with credential metadata), or `undefined` when no level supplies
   * the provider.
   * @throws {ScopeError} `SCOPE_NOT_FOUND` when a named project or workspace is
   * missing; `SCOPE_FORBIDDEN` when the referenced credential is from another
   * organization.
   */
  async findIntegration(
    scope: BindingScope,
    provider: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveIntegrationBinding | undefined> {
    const normalizedProvider = scopeText(provider, "provider", 120).toLowerCase();
    const chain = await this.scopeChain(scope, ...args);
    for (const entry of chain) {
      const binding = await this.integrations().findRow(
        entry.scopeType,
        entry.scopeId,
        entry.organizationId,
        normalizedProvider,
        ...args
      );
      if (!binding) continue;
      const credential = await this.credentialFor(binding, ...args);
      return {
        binding,
        effectiveScope: entry.scopeType,
        sourceId: entry.scopeId,
        credential,
      };
    }
    return undefined;
  }

  /**
   * @description Resolve the effective integration binding for a provider,
   * throwing when it is missing at every level.
   * @param {BindingScope} scope - selector that starts the scope chain.
   * @param {string} provider - provider identifier.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding with
   * credential metadata.
   * @throws {ScopeError} `BINDING_NOT_FOUND` when no level supplies the
   * provider.
   */
  async resolveIntegration(
    scope: BindingScope,
    provider: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EffectiveIntegrationBinding> {
    const effective = await this.findIntegration(scope, provider, ...args);
    if (!effective) {
      throw new ScopeError(
        "BINDING_NOT_FOUND",
        `No integration binding "${provider}" was found in the project, workspace, or organization scope`
      );
    }
    return effective;
  }

  private async credentialFor(
    binding: IntegrationBindingView,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView | undefined> {
    if (!binding.credentialBindingId) return undefined;
    const credential = await this.credentials().get(
      binding.credentialBindingId,
      binding.organizationId,
      ...args
    );
    return credential;
  }
}
