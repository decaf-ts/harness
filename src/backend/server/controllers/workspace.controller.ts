import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { HarnessError } from "../../../shared/errors";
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
   * @description Read the current bounded session-indexing status
   * @summary `GET /workspaces/index` returns {@link WorkspaceIndexStatus}:
   * the effective `indexConcurrency`/`indexLimit`, and the `indexed`,
   * `pending`, `inFlight`, `complete` counts of the current or last run. A
   * server booted without a session store reports zero counts.
   * @return {Promise<object>} the live `WorkspaceIndexStatus`.
   */
  @Get("index")
  indexStatus() {
    return this.workspaces.indexStatus();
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
   * @description Create a workspace
   * @summary `POST /workspaces` registers the folder and answers the workspace
   * and whether it was created. An optional `projectId` adds the folder to that
   * project (moving it out of any other project); `null` says the caller chose
   * no project. When the body does not mention a project and the workspace is
   * new, the server applies the suggestion rule of
   * {@link ProjectService.suggestFor} (ending in the Default project, with
   * `reason: "default"`) and adds the folder to the suggested project. An
   * existing workspace is never moved by the rule.
   */
  @Post()
  async create(@Body() body: WorkspaceCreateRequest = {} as WorkspaceCreateRequest) {
    const projectId = body?.projectId;
    if (
      projectId !== undefined &&
      projectId !== null &&
      typeof projectId !== "string"
    ) {
      throw new HarnessError(
        "projectId must be a string or null",
        "ValidationError",
        400
      );
    }
    const result = await this.workspaces.create(body);
    const workspaceId = result.workspace.workspaceId;
    if (projectId === undefined) {
      if (result.created) {
        const suggestion = await projects().suggestFor(result.workspace.path);
        if (suggestion) {
          await projects().addWorkspace(suggestion.projectId, workspaceId);
        }
      }
    } else if (projectId) {
      await projects().addWorkspace(projectId, workspaceId);
    }
    return result;
  }

  /**
   * @description Archive a session in the workspace registry
   * @summary `POST /workspaces/sessions/:sessionId/archive` accepts an optional
   * `{ "stopActivity": true }` body. Without it a session that a provider
   * reports active is refused with a 409 `WORKSPACE_SESSION_ACTIVE`; with it the
   * archive is written and the providers are then asked to stop the session's
   * running work.
   * @param {string} sessionId - the session to archive.
   * @param {object} [body] - optional archive choices; `stopActivity` requests
   * stopping the session's running work.
   */
  @Post("sessions/:sessionId/archive")
  archiveSession(
    @Param("sessionId") sessionId: string,
    @Body() body: { stopActivity?: boolean } = {}
  ) {
    return this.workspaces.archiveSession(sessionId, {
      stopActivity: body?.stopActivity === true,
    });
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
   * @description Mark a session as unread.
   */
  @Post("sessions/:sessionId/unread")
  @HttpCode(200)
  markUnread(@Param("sessionId") sessionId: string) {
    return this.workspaces.markUnread(sessionId);
  }

  /**
   * @description Mark a session as read.
   */
  @Post("sessions/:sessionId/read")
  @HttpCode(200)
  markRead(@Param("sessionId") sessionId: string) {
    return this.workspaces.markRead(sessionId);
  }

  /**
   * @description Read one workspace's activity descriptor
   * @summary `GET /workspaces/:id/activity` returns the active sessions, the
   * archived sessions of the workspace, and the bounded-index status; 404 when
   * the workspace is unknown.
   * @param {string} id - the workspace id.
   */
  @Get(":id/activity")
  async activity(@Param("id") id: string) {
    const activity = await this.workspaces.activity(id);
    if (!activity) {
      throw new HarnessError(
        `Workspace "${id}" was not found`,
        "NotFoundError",
        404
      );
    }
    return activity;
  }

  /**
   * @description Run one bounded indexing pass over a workspace's sessions
   * @summary `POST /workspaces/:id/index` resolves the workspace's sessions
   * through the session store, capped at `indexLimit` with at most
   * `indexConcurrency` resolutions in flight, and returns the settled
   * {@link WorkspaceIndexStatus}.
   * @param {string} id - the workspace to index.
   */
  @Post(":id/index")
  indexWorkspace(@Param("id") id: string) {
    return this.workspaces.indexWorkspace(id);
  }

  /**
   * @description Archive every unarchived session of a workspace
   * @summary `POST /workspaces/:id/sessions/archive` archives all candidates in
   * one durable write and returns {@link WorkspaceArchiveAllValue}; it writes
   * nothing and answers 409 when any candidate is active, and 404 when the
   * workspace is unknown.
   * @param {string} id - the workspace whose sessions to archive.
   */
  @Post(":id/sessions/archive")
  async archiveAllSessions(@Param("id") id: string) {
    const value = await this.workspaces.archiveAllSessions(id);
    if (!value) {
      throw new HarnessError(
        `Workspace "${id}" was not found`,
        "NotFoundError",
        404
      );
    }
    return value;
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
   * @description Read the workspace's current git branch
   * @summary `GET /workspaces/:id/branch` returns `{ branch }` where `branch`
   * is the checked-out branch of the workspace path, or `null` when the path
   * is not a git repository or the branch cannot be read; 404 when the
   * workspace is unknown.
   * @param {string} id - the workspace id.
   */
  @Get(":id/branch")
  async branch(@Param("id") id: string) {
    const value = await this.workspaces.branch(id);
    if (!value) {
      throw new HarnessError(
        `Workspace "${id}" was not found`,
        "NotFoundError",
        404
      );
    }
    return value;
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
