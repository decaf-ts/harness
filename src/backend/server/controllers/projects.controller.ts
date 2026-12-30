import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { ProjectService } from "../../core/project/ProjectService";
import type {
  CreateProjectRequest,
  UpdateProjectRequest,
} from "../../core/project/models";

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
  constructor(private readonly context: DecafRequestContext) {}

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
  create(@Body() body: CreateProjectRequest) {
    return projects().create(body, this.context);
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
  update(@Param("id") id: string, @Body() body: UpdateProjectRequest) {
    return projects().update(id, body ?? {}, this.context);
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
