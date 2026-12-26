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
import { CredentialBindingService } from "../../core/scoping/CredentialBindingService";
import { EffectiveBindingResolver } from "../../core/scoping/EffectiveBindingResolver";
import type {
  CreateCredentialBindingRequest,
  UpdateCredentialBindingRequest,
} from "../../core/scoping/models";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

function credentials(): CredentialBindingService {
  return Service.get<CredentialBindingService>("harness-credential-bindings");
}

function effective(): EffectiveBindingResolver {
  return Service.get<EffectiveBindingResolver>("harness-effective-bindings");
}

/**
 * @description REST surface for credential bindings and their effective
 * resolution.
 * @summary Organization bindings live under `/credentials`; project and
 * workspace bindings live under `/projects/:projectId/credentials` and
 * `/workspaces/:workspaceId/credentials`. Every response carries `secretRef`
 * only, never a resolved secret value.
 * @class CredentialsController
 * @category Scoping
 */
@Controller()
export class CredentialsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List organization-scoped credential bindings.
   * @param {string} [organizationId] - tenant id; defaults to the single organization.
   * @returns {Promise<CredentialBindingView[]>} bindings sorted by key.
   */
  @Get("credentials")
  listOrganization(@Query("organizationId") organizationId?: string) {
    return credentials().list(
      "organization",
      organizationId,
      organizationId,
      this.context
    );
  }

  /**
   * @description Create an organization-scoped credential binding.
   * @param {CreateCredentialBindingRequest} body - key, secret reference, and optional metadata.
   * @returns {Promise<CredentialBindingView>} the created binding.
   */
  @ComputerOnly()
  @Post("credentials")
  createOrganization(@Body() body: CreateCredentialBindingRequest) {
    return credentials().create(
      "organization",
      body?.organizationId,
      body ?? ({} as CreateCredentialBindingRequest),
      this.context
    );
  }

  /**
   * @description Read one credential binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id supplied as `?organizationId=`;
   * defaults to the single organization. A binding in another organization is
   * reported as not found.
   * @returns {Promise<CredentialBindingView>} the binding.
   */
  @Get("credentials/:id")
  get(
    @Param("id") id: string,
    @Query("organizationId") organizationId?: string
  ) {
    return credentials().get(id, organizationId, this.context);
  }

  /**
   * @description Patch one credential binding by id.
   * @param {string} id - binding id.
   * @param {UpdateCredentialBindingRequest} body - fields to replace.
   * @param {string} [organizationId] - tenant id supplied as `?organizationId=`;
   * defaults to the single organization. A binding in another organization is
   * reported as not found.
   * @returns {Promise<CredentialBindingView>} the updated binding.
   */
  @ComputerOnly()
  @Patch("credentials/:id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateCredentialBindingRequest,
    @Query("organizationId") organizationId?: string
  ) {
    return credentials().update(id, body ?? {}, organizationId, this.context);
  }

  /**
   * @description Delete one credential binding by id.
   * @param {string} id - binding id.
   * @param {string} [organizationId] - tenant id supplied as `?organizationId=`;
   * defaults to the single organization. A binding in another organization is
   * reported as not found.
   * @returns {Promise<{ deleted: true }>} confirmation result.
   */
  @ComputerOnly()
  @Delete("credentials/:id")
  remove(
    @Param("id") id: string,
    @Query("organizationId") organizationId?: string
  ) {
    return credentials().delete(id, organizationId, this.context);
  }

  /**
   * @description Resolve the effective organization credential binding for a key.
   * @param {string} key - logical credential key.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<EffectiveCredentialBinding>} the winning binding and scope.
   */
  @Get("credentials/:key/effective")
  effectiveOrganization(
    @Param("key") key: string,
    @Query("organizationId") organizationId?: string
  ) {
    return effective().resolveCredential({ organizationId }, key, this.context);
  }

  /**
   * @description List project-scoped credential bindings.
   * @param {string} projectId - project id.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<CredentialBindingView[]>} bindings sorted by key.
   */
  @Get("projects/:projectId/credentials")
  listProject(
    @Param("projectId") projectId: string,
    @Query("organizationId") organizationId?: string
  ) {
    return credentials().list(
      "project",
      projectId,
      organizationId,
      this.context
    );
  }

  /**
   * @description Create a project-scoped credential binding.
   * @param {string} projectId - project id.
   * @param {CreateCredentialBindingRequest} body - key, secret reference, and optional metadata.
   * @returns {Promise<CredentialBindingView>} the created binding.
   */
  @ComputerOnly()
  @Post("projects/:projectId/credentials")
  createProject(
    @Param("projectId") projectId: string,
    @Body() body: CreateCredentialBindingRequest
  ) {
    return credentials().create(
      "project",
      projectId,
      body ?? ({} as CreateCredentialBindingRequest),
      this.context
    );
  }

  /**
   * @description Resolve the effective credential binding for a project.
   * @param {string} projectId - project id.
   * @param {string} key - logical credential key.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<EffectiveCredentialBinding>} the winning binding and scope.
   */
  @Get("projects/:projectId/credentials/:key/effective")
  effectiveProject(
    @Param("projectId") projectId: string,
    @Param("key") key: string,
    @Query("organizationId") organizationId?: string
  ) {
    return effective().resolveCredential(
      { organizationId, projectId },
      key,
      this.context
    );
  }

  /**
   * @description List workspace-scoped credential bindings.
   * @param {string} workspaceId - workspace id.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<CredentialBindingView[]>} bindings sorted by key.
   */
  @Get("workspaces/:workspaceId/credentials")
  listWorkspace(
    @Param("workspaceId") workspaceId: string,
    @Query("organizationId") organizationId?: string
  ) {
    return credentials().list(
      "workspace",
      workspaceId,
      organizationId,
      this.context
    );
  }

  /**
   * @description Create a workspace-scoped credential binding.
   * @param {string} workspaceId - workspace id.
   * @param {CreateCredentialBindingRequest} body - key, secret reference, and optional metadata.
   * @returns {Promise<CredentialBindingView>} the created binding.
   */
  @ComputerOnly()
  @Post("workspaces/:workspaceId/credentials")
  createWorkspace(
    @Param("workspaceId") workspaceId: string,
    @Body() body: CreateCredentialBindingRequest
  ) {
    return credentials().create(
      "workspace",
      workspaceId,
      body ?? ({} as CreateCredentialBindingRequest),
      this.context
    );
  }

  /**
   * @description Resolve the effective credential binding for a workspace.
   * @param {string} workspaceId - workspace id.
   * @param {string} key - logical credential key.
   * @param {string} [organizationId] - tenant id.
   * @returns {Promise<EffectiveCredentialBinding>} the winning binding and scope.
   */
  @Get("workspaces/:workspaceId/credentials/:key/effective")
  effectiveWorkspace(
    @Param("workspaceId") workspaceId: string,
    @Param("key") key: string,
    @Query("organizationId") organizationId?: string
  ) {
    return effective().resolveCredential(
      { organizationId, workspaceId },
      key,
      this.context
    );
  }
}
