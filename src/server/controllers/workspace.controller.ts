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
  Sse,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Service } from "@decaf-ts/for-nest";
import { Service as CoreService } from "@decaf-ts/core";
import { Observable, from, merge, of } from "rxjs";
import { map, switchMap } from "rxjs/operators";
import { HarnessError } from "../../core/errors";
import type { EventBus } from "../../core/events/EventBus";
import type { ProjectService } from "../../core/project/ProjectService";
import {
  WorkspaceRegistry,
  WORKSPACE_REGISTRY_CHANNEL,
} from "../../core/workspace/WorkspaceRegistry";
import { WorkspaceDirectoryPicker } from "../../core/workspace/WorkspaceDirectoryPicker";
import type {
  WorkspaceCreateRequest,
  WorkspaceFollowFrame,
} from "../../core/workspace/types";

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new HarnessError(
      `A ${field} string is required`,
      "ValidationError",
      400
    );
  }
  return value;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  return requireString(value, field);
}

function projects(): ProjectService {
  return CoreService.get<ProjectService>("harness-projects");
}

/**
 * @description REST surface for runtime workspaces.
 * @summary Mounted at `/workspaces`. Manages the workspace registry (list,
 * create, rename, delete, select, ordering), session attachments, the
 * filesystem directory picker, and the SSE follow stream that republishes
 * baseline and live registry frames.
 * @class WorkspaceController
 * @category Workspaces
 */
@Controller("workspaces")
export class WorkspaceController {
  constructor(
    @Service("harness-workspace-registry")
    private readonly workspaces: WorkspaceRegistry,
    @Service("harness-workspace-picker")
    private readonly picker: WorkspaceDirectoryPicker,
    @Service("harness-event-bus")
    private readonly bus: EventBus
  ) {}

  /**
   * @description Read the workspace registry baseline snapshot.
   */
  @Get("baseline")
  baseline() {
    return this.workspaces.baseline();
  }

  /**
   * @description SSE stream: emits the baseline, then live registry follow frames.
   */
  @Sse("stream")
  stream(): Observable<MessageEvent> {
    return from(this.workspaces.baseline()).pipe(
      switchMap((baseline) =>
        merge(
          of<MessageEvent>({ type: "baseline", data: baseline }),
          this.bus
            .observable<WorkspaceFollowFrame>(WORKSPACE_REGISTRY_CHANNEL)
            .pipe(
              map(
                (frame) =>
                  ({ type: frame.type, data: frame } as MessageEvent)
              )
            )
        )
      )
    );
  }

  /**
   * @description List directories available to the filesystem picker.
   */
  @Get("picker/list")
  pickerList(@Query("path") path?: string) {
    return this.picker.list(path);
  }

  /**
   * @description Create a directory from the picker.
   */
  @Post("picker/create")
  pickerCreate(
    @Body() body: { path?: string; name?: string } = {}
  ) {
    return this.picker.createDirectory(
      requireString(body?.path, "path"),
      requireString(body?.name, "name")
    );
  }

  /**
   * @description List registered workspaces.
   */
  @Get()
  list() {
    return this.workspaces.list();
  }

  /**
   * @description Create a workspace.
   */
  @Post()
  create(@Body() body: WorkspaceCreateRequest = {} as WorkspaceCreateRequest) {
    return this.workspaces.create(body);
  }

  /**
   * @description Archive a session in the workspace registry.
   */
  @Post("sessions/:sessionId/archive")
  archiveSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.archiveSession(sessionId);
  }

  /**
   * @description Unarchive a session.
   */
  @Post("sessions/:sessionId/unarchive")
  unarchiveSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.unarchiveSession(sessionId);
  }

  /**
   * @description Pin a session to the top of its list.
   */
  @Post("sessions/:sessionId/pin")
  pinSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.pinSession(sessionId);
  }

  /**
   * @description Unpin a session.
   */
  @Post("sessions/:sessionId/unpin")
  unpinSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.unpinSession(sessionId);
  }

  /**
   * @description Read one workspace; 404 when unknown.
   */
  @Get(":id")
  async get(@Param("id") id: string) {
    const workspace = await this.workspaces.get(id);
    if (!workspace) {
      throw new HarnessError(
        `Workspace "${id}" was not found`,
        "NotFoundError",
        404
      );
    }
    return workspace;
  }

  /**
   * @description Read the workspace's runtime status.
   */
  @Get(":id/status")
  status(@Param("id") id: string) {
    return this.workspaces.status(id);
  }

  /**
   * @description Rename a workspace.
   */
  @Patch(":id")
  rename(
    @Param("id") id: string,
    @Body() body: { title?: string } = {}
  ) {
    return this.workspaces.rename(id, requireString(body?.title, "title"));
  }

  /**
   * @description Delete a workspace; 404 when unknown.
   */
  @Delete(":id")
  async remove(@Param("id") id: string) {
    const deleted = await this.workspaces.delete(id);
    if (!deleted) {
      throw new HarnessError(
        `Workspace "${id}" was not found`,
        "NotFoundError",
        404
      );
    }
    return { deleted: true };
  }

  /**
   * @description Mark a workspace as the selected one.
   */
  @Post(":id/select")
  select(@Param("id") id: string) {
    return this.workspaces.select(id);
  }

  /**
   * @description Move a workspace before another workspace.
   */
  @Post(":id/order")
  order(
    @Param("id") id: string,
    @Body() body: { beforeWorkspaceId?: string } = {}
  ) {
    return this.workspaces.insertBefore(
      id,
      optionalString(body?.beforeWorkspaceId, "beforeWorkspaceId")
    );
  }

  /**
   * @description Attach a session to a workspace.
   */
  @Post(":id/sessions")
  attachSession(
    @Param("id") id: string,
    @Body() body: { sessionId?: string } = {}
  ) {
    return this.workspaces.attachSession(
      id,
      requireString(body?.sessionId, "sessionId")
    );
  }

  /**
   * @description Detach a session from a workspace.
   */
  @Delete(":id/sessions/:sessionId")
  detachSession(
    @Param("id") id: string,
    @Param("sessionId") sessionId: string
  ) {
    return this.workspaces.detachSession(id, sessionId);
  }

  /**
   * @description Reorder a session within its workspace.
   */
  @Post(":id/sessions/:sessionId/order")
  orderSession(
    @Param("id") id: string,
    @Param("sessionId") sessionId: string,
    @Body() body: { beforeSessionId?: string } = {}
  ) {
    return this.workspaces.insertSessionBefore(
      id,
      sessionId,
      optionalString(body?.beforeSessionId, "beforeSessionId")
    );
  }

  /**
   * @description Reverse lookup: projects assigned to this workspace.
   */
  @Get(":id/projects")
  listProjects(@Param("id") id: string) {
    return projects().listByWorkspace(id);
  }

  /**
   * @description Assign a project to this workspace.
   */
  @Post(":id/projects")
  assignProject(
    @Param("id") id: string,
    @Body() body: { projectId?: string; reassign?: boolean } = {}
  ) {
    return projects().assignWorkspace(
      requireString(body?.projectId, "projectId"),
      id,
      { reassign: body?.reassign }
    );
  }

  /**
   * @description Remove a project from this workspace.
   */
  @Delete(":id/projects/:projectId")
  unassignProject(
    @Param("id") id: string,
    @Param("projectId") projectId: string
  ) {
    return projects().clearWorkspace(projectId, id);
  }
}
