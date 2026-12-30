import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { ProjectService } from "../../core/project/ProjectService";
import type {
  CreateProjectRequest,
  UpdateProjectRequest,
} from "../../core/project/models";
import { personCheck } from "../auth/approval-access";
import { assertComputerOnly } from "../auth/limited-device";
import {
  actorOf,
  ProjectActionsService,
  type ProjectPauseResult,
  type ProjectResumeResult,
} from "../services/ProjectActionsService";

function projects(): ProjectService {
  return Service.get<ProjectService>("harness-projects");
}

/**
 * @description REST surface for projects.
 * @summary Mounted at `/projects`; projects group board tasks and bind an
 * optional workspace and default branch.
 * @class ProjectController
 * @category Projects
 */
@Controller("projects")
export class ProjectController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly actions: ProjectActionsService
  ) {}

  /**
   * @description List projects sorted by name.
   */
  @Get()
  list() {
    return projects().list(this.context);
  }

  /**
   * @description Create a project.
   */
  @Post()
  create(
    @Body() body: CreateProjectRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return this.actions.create(body, { by: actorOf(headers) }, this.context);
  }

  /**
   * @description Read one project.
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return projects().get(id, this.context);
  }

  /**
   * @description Update a project's mutable fields.
   */
  @Patch(":id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateProjectRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return this.actions.update(
      id,
      body ?? {},
      { by: actorOf(headers) },
      this.context
    );
  }

  /**
   * @description Pause a project, optionally stopping what runs
   * @param {string} id - the project id.
   * @param {{ stop?: boolean }} [body] - whether to stop what is at work.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   * @return {Promise<ProjectPauseResult>} the project and what was stopped.
   * @method
   */
  @Post(":id/pause")
  pause(
    @Param("id") id: string,
    @Body() body: { stop?: boolean } = {},
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<ProjectPauseResult> {
    assertComputerOnly(headers);
    return this.actions.pause(
      id,
      { stop: Boolean(body?.stop), by: actorOf(headers) },
      this.context
    );
  }

  /**
   * @description Resume a paused project; a wide agent asks the human check once
   * @param {string} id - the project id.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   * @return {Promise<ProjectResumeResult>} the project, what started and the failures.
   * @method
   */
  @Post(":id/resume")
  resume(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<ProjectResumeResult> {
    assertComputerOnly(headers);
    return this.actions.resume(
      id,
      { by: actorOf(headers), approve: personCheck(headers) },
      this.context
    );
  }

  /**
   * @description Archive a project
   * @param {string} id - the project id.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   * @return {Promise<import("../../core/project/models").ProjectView>} the archived project.
   * @method
   */
  @Post(":id/archive")
  archive(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return this.actions.archive(id, { by: actorOf(headers) }, this.context);
  }

  /**
   * @description Restore an archived project
   * @param {string} id - the project id.
   * @param {ApprovalAccessHeaders} [headers] - request headers; a limited device gets 403.
   * @return {Promise<import("../../core/project/models").ProjectView>} the restored project.
   * @method
   */
  @Post(":id/restore")
  restore(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    assertComputerOnly(headers);
    return this.actions.restore(id, { by: actorOf(headers) }, this.context);
  }

  /**
   * @description Assign or reassign the project's workspace.
   */
  @Put(":id/workspaces")
  assignWorkspace(
    @Param("id") id: string,
    @Body() body: { workspaceId?: string; reassign?: boolean } = {}
  ) {
    return projects().assignWorkspace(
      id,
      body?.workspaceId as string,
      { reassign: body?.reassign },
      this.context
    );
  }

  /**
   * @description Clear the project's workspace assignment.
   */
  @Delete(":id/workspaces")
  clearWorkspace(@Param("id") id: string) {
    return projects().clearWorkspace(id, undefined, this.context);
  }

  /**
   * @description Add a folder to the project; `move` takes it from the project that has it.
   */
  @Post(":id/workspaces")
  addWorkspace(
    @Param("id") id: string,
    @Body() body: { workspaceId?: string; move?: boolean } = {}
  ) {
    return projects().addWorkspace(
      id,
      body?.workspaceId as string,
      { move: body?.move },
      this.context
    );
  }

  /**
   * @description Take a folder out of the project.
   */
  @Delete(":id/workspaces/:workspaceId")
  removeWorkspace(
    @Param("id") id: string,
    @Param("workspaceId") workspaceId: string
  ) {
    return projects().removeWorkspace(id, workspaceId, this.context);
  }
}
