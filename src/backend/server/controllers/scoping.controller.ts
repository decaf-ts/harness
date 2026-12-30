import "reflect-metadata";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { EffectiveBindingResolver } from "../../core/scoping/EffectiveBindingResolver";

function effective(): EffectiveBindingResolver {
  return Service.get<EffectiveBindingResolver>("harness-effective-bindings");
}

/**
 * @description Generic effective-binding resolution for callers that already
 * hold a full scope selector (organization, project, and workspace).
 * @summary Walks project → workspace → organization and returns the matched
 * binding with `effectiveScope` and `sourceId`. Never returns a secret value.
 * @class ScopingController
 * @category Scoping
 */
@Controller("scoping")
export class ScopingController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Resolve an effective credential binding for a scope selector.
   * @param {string} key - logical credential key.
   * @param {string} [organizationId] - tenant id.
   * @param {string} [projectId] - project whose scope should be consulted.
   * @param {string} [workspaceId] - workspace to consult explicitly.
   * @returns {Promise<EffectiveCredentialBinding>} the winning binding and scope.
   * @throws {ScopeError} when no binding exists in the scope hierarchy.
   */
  @Get("effective/credential/:key")
  resolveCredential(
    @Param("key") key: string,
    @Query("organizationId") organizationId?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return effective().resolveCredential(
      { organizationId, projectId, workspaceId },
      key,
      this.context
    );
  }

  /**
   * @description Resolve an effective integration binding for a scope selector.
   * @param {string} provider - provider identifier.
   * @param {string} [organizationId] - tenant id.
   * @param {string} [projectId] - project whose scope should be consulted.
   * @param {string} [workspaceId] - workspace to consult explicitly.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding and scope.
   * @throws {ScopeError} when no binding exists in the scope hierarchy.
   */
  @Get("effective/integration/:provider")
  resolveIntegration(
    @Param("provider") provider: string,
    @Query("organizationId") organizationId?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return effective().resolveIntegration(
      { organizationId, projectId, workspaceId },
      provider,
      this.context
    );
  }
}
