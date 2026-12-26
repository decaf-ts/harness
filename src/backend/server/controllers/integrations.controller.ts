import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { EffectiveBindingResolver } from "../../core/scoping/EffectiveBindingResolver";
import { IntegrationBindingService } from "../../core/scoping/IntegrationBindingService";
import type {
  CreateIntegrationBindingRequest,
  UpdateIntegrationBindingRequest,
} from "../../core/scoping/models";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

function integrations(): IntegrationBindingService {
  return Service.get<IntegrationBindingService>("harness-integration-bindings");
}

function effective(): EffectiveBindingResolver {
  return Service.get<EffectiveBindingResolver>("harness-effective-bindings");
}

/**
 * @description REST surface for integration bindings and their effective
 * resolution.
 * @summary Organization bindings live under `/integrations`; project and
 * workspace bindings live under `/projects/:projectId/integrations` and
 * `/workspaces/:workspaceId/integrations`. Effective responses include the
 * matched binding, its effective scope, its source id, and the referenced
 * credential binding metadata (never a secret value).
 * @class IntegrationsController
 * @category Scoping
 */
@Controller()
export class IntegrationsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List organization-scoped integration bindings.
   * @param {string} [organizationId] - tenant id; defaults to the single organization.
   * @returns {Promise<IntegrationBindingView[]>} bindings sorted by provider.
   */
  @Get("integrations")
  listOrganization(@Query("organizationId") organizationId?: string) {
    return integrations().list(
      "organization",
      organizationId,
      organizationId,
      this.context
    );
  }

  /**
   * @description Create an organization-scoped integration binding.
   * @param {CreateIntegrationBindingRequest} body - provider, non-secret config, and optional credential reference.
   * @returns {Promise<IntegrationBindingView>} the created binding.
   */
  @ComputerOnly()
  @Post("integrations")
  createOrganization(@Body() body: CreateIntegrationBindingRequest) {
    return integrations().create(
      "organization",
      body?.organizationId,
      body ?? ({} as CreateIntegrationBindingRequest),
      this.context
    );
  }

  /**
   * @description Read one integration binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id supplied as `?organizationId=`;
   * defaults to the single organization. A binding in another organization is
   * reported as not found.
   * @returns {Promise<IntegrationBindingView>} the binding.
   */
  @Get("integrations/:id")
  get(
    @Param("id") id: string,
    @Query("organizationId") organizationId?: string
  ) {
    return integrations().get(id, organizationId, this.context);
  }

  /**
   * @description Patch one integration binding by id.
   * @param {string} id - binding id.
   * @param {UpdateIntegrationBindingRequest} body - fields to replace.
   * @param {string} [organizationId] - tenant id supplied as `?organizationId=`;
   * defaults to the single organization. A binding in another organization is
   * reported as not found.
   * @returns {Promise<IntegrationBindingView>} the updated binding.
   */
  @ComputerOnly()
  @Patch("integrations/:id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateIntegrationBindingRequest,
    @Query("organizationId") organizationId?: string
  ) {
    return integrations().update(id, body ?? {}, organizationId, this.context);
  }

  /**
   * @description Delete one integration binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id supplied as `?organizationId=`;
   * defaults to the single organization. A binding in another organization is
   * reported as not found.
   * @returns {Promise<{ deleted: true }>} confirmation result.
   */
  @ComputerOnly()
  @Delete("integrations/:id")
  remove(
    @Param("id") id: string,
    @Query("organizationId") organizationId?: string
  ) {
    return integrations().delete(id, organizationId, this.context);
  }

  /**
   * @description Resolve the effective organization integration for a provider.
   * @param {string} provider - provider identifier.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding and scope.
   */
  @Get("integrations/:provider/effective")
  effectiveOrganization(
    @Param("provider") provider: string,
    @Query("organizationId") organizationId?: string
  ) {
    return effective().resolveIntegration(
      { organizationId },
      provider,
      this.context
    );
  }

  /**
   * @description List project-scoped integration bindings.
   * @param {string} projectId - project id.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<IntegrationBindingView[]>} bindings sorted by provider.
   */
  @Get("projects/:projectId/integrations")
  listProject(
    @Param("projectId") projectId: string,
    @Query("organizationId") organizationId?: string
  ) {
    return integrations().list(
      "project",
      projectId,
      organizationId,
      this.context
    );
  }

  /**
   * @description Create a project-scoped integration binding.
   * @param {string} projectId - project id.
   * @param {CreateIntegrationBindingRequest} body - provider, non-secret config, and optional credential reference.
   * @returns {Promise<IntegrationBindingView>} the created binding.
   */
  @ComputerOnly()
  @Post("projects/:projectId/integrations")
  createProject(
    @Param("projectId") projectId: string,
    @Body() body: CreateIntegrationBindingRequest
  ) {
    return integrations().create(
      "project",
      projectId,
      body ?? ({} as CreateIntegrationBindingRequest),
      this.context
    );
  }

  /**
   * @description Resolve the effective integration binding for a project.
   * @param {string} projectId - project id.
   * @param {string} provider - provider identifier.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding and scope.
   */
  @Get("projects/:projectId/integrations/:provider/effective")
  effectiveProject(
    @Param("projectId") projectId: string,
    @Param("provider") provider: string,
    @Query("organizationId") organizationId?: string
  ) {
    return effective().resolveIntegration(
      { organizationId, projectId },
      provider,
      this.context
    );
  }

  /**
   * @description List workspace-scoped integration bindings.
   * @param {string} workspaceId - workspace id.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<IntegrationBindingView[]>} bindings sorted by provider.
   */
  @Get("workspaces/:workspaceId/integrations")
  listWorkspace(
    @Param("workspaceId") workspaceId: string,
    @Query("organizationId") organizationId?: string
  ) {
    return integrations().list(
      "workspace",
      workspaceId,
      organizationId,
      this.context
    );
  }

  /**
   * @description Create a workspace-scoped integration binding.
   * @param {string} workspaceId - workspace id.
   * @param {CreateIntegrationBindingRequest} body - provider, non-secret config, and optional credential reference.
   * @returns {Promise<IntegrationBindingView>} the created binding.
   */
  @ComputerOnly()
  @Post("workspaces/:workspaceId/integrations")
  createWorkspace(
    @Param("workspaceId") workspaceId: string,
    @Body() body: CreateIntegrationBindingRequest
  ) {
    return integrations().create(
      "workspace",
      workspaceId,
      body ?? ({} as CreateIntegrationBindingRequest),
      this.context
    );
  }

  /**
   * @description Resolve the effective integration binding for a workspace.
   * @param {string} workspaceId - workspace id.
   * @param {string} provider - provider identifier.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<EffectiveIntegrationBinding>} the winning binding and scope.
   */
  @Get("workspaces/:workspaceId/integrations/:provider/effective")
  effectiveWorkspace(
    @Param("workspaceId") workspaceId: string,
    @Param("provider") provider: string,
    @Query("organizationId") organizationId?: string
  ) {
    return effective().resolveIntegration(
      { organizationId, workspaceId },
      provider,
      this.context
    );
  }
}
