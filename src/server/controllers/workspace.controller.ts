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
import { Observable, from, merge, of } from "rxjs";
import { map, switchMap } from "rxjs/operators";
import { HarnessError } from "../../core/errors";
import type { EventBus } from "../../core/events/EventBus";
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

  @Get("baseline")
  baseline() {
    return this.workspaces.baseline();
  }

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

  @Get("picker/list")
  pickerList(@Query("path") path?: string) {
    return this.picker.list(path);
  }

  @Post("picker/create")
  pickerCreate(
    @Body() body: { path?: string; name?: string } = {}
  ) {
    return this.picker.createDirectory(
      requireString(body?.path, "path"),
      requireString(body?.name, "name")
    );
  }

  @Get()
  list() {
    return this.workspaces.list();
  }

  @Post()
  create(@Body() body: WorkspaceCreateRequest = {} as WorkspaceCreateRequest) {
    return this.workspaces.create(body);
  }

  @Post("sessions/:sessionId/archive")
  archiveSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.archiveSession(sessionId);
  }

  @Post("sessions/:sessionId/unarchive")
  unarchiveSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.unarchiveSession(sessionId);
  }

  @Post("sessions/:sessionId/pin")
  pinSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.pinSession(sessionId);
  }

  @Post("sessions/:sessionId/unpin")
  unpinSession(@Param("sessionId") sessionId: string) {
    return this.workspaces.unpinSession(sessionId);
  }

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

  @Get(":id/status")
  status(@Param("id") id: string) {
    return this.workspaces.status(id);
  }

  @Patch(":id")
  rename(
    @Param("id") id: string,
    @Body() body: { title?: string } = {}
  ) {
    return this.workspaces.rename(id, requireString(body?.title, "title"));
  }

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

  @Post(":id/select")
  select(@Param("id") id: string) {
    return this.workspaces.select(id);
  }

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

  @Delete(":id/sessions/:sessionId")
  detachSession(
    @Param("id") id: string,
    @Param("sessionId") sessionId: string
  ) {
    return this.workspaces.detachSession(id, sessionId);
  }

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
}
