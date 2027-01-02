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
  Query,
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
import { ProjectOverviewService } from "../services/ProjectOverviewService";
import type {
  ProjectDetail,
  ProjectTaskRow,
  ProjectsOverview,
} from "../../../shared/projects";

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
    private readonly actions: ProjectActionsService,
    private readonly overviewService: ProjectOverviewService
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
   * @description Read the totals and the line of each project
   * @param {string} [days] - table period: `7`, `30`, or absent for the month.
   * @param {string} [agentId] - agent profile of the table period.
   * @return {Promise<ProjectsOverview>} the totals and the project lines.
   * @method
   */
  @Get("overview")
  overview(
    @Query("days") days?: string,
    @Query("agentId") agentId?: string
  ): Promise<ProjectsOverview> {
    return this.overviewService.overview({ days, agentId }, this.context);
  }

  /**
   * @description Read one page of the tasks of all projects
   * @param {string} view - `open` or `attention`.
   * @param {string} [projectId] - only the tasks of this project.
   * @param {string} [page] - page number from 1.
   * @param {string} [limit] - rows per page from 1 to 100; 50 when absent.
   * @return {Promise<{ rows: ProjectTaskRow[]; total: number }>} the rows of the page and the total.
   * @method
   */
  @Get("tasks")
  tasks(
    @Query("view") view?: string,
    @Query("projectId") projectId?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ): Promise<{ rows: ProjectTaskRow[]; total: number }> {
    return this.overviewService.taskPage(
      { view, projectId, page, limit },
      this.context
    );
  }

  /**
   * @description Read one project.
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return projects().get(id, this.context);
  }

  /**
   * @description Read one project with its folders, last tasks, last conversations and integrations
   * @param {string} id - the project id.
   * @return {Promise<ProjectDetail>} the project detail; `404` when unknown.
   * @method
   */
  @Get(":id/overview")
  detail(@Param("id") id: string): Promise<ProjectDetail> {
    return this.overviewService.detail(id, this.context);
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
   * @description Add a folder to the project; a folder of another project moves here.
   * @summary Answers `201` with the updated project; a `move` field in the
   * body is ignored, the move always happens.
   */
  @Post(":id/workspaces")
  addWorkspace(
    @Param("id") id: string,
    @Body() body: { workspaceId?: string } = {}
  ) {
    return projects().addWorkspace(
      id,
      body?.workspaceId as string,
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
