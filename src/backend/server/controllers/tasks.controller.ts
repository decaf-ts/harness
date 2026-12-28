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
  Query,
} from "@nestjs/common";
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { TaskService } from "../../core/task/TaskService";
import { TaskRoutingService } from "../../core/task/TaskRoutingService";
import { TaskMessage } from "../../core/task/models";
import { TaskError } from "../../core/task/errors";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { personCheck } from "../auth/approval-access";
import type {
  CreateTaskRequest,
  DecomposeRequest,
  RouteTaskRequest,
  TaskStatus,
  UpdateTaskRequest,
} from "../../core/task/types";

// Core cannot import `expose`; a generated route would write rows around the service.
expose("never")(TaskMessage);

const CREATE_TASK_FIELDS: readonly (keyof CreateTaskRequest)[] = [
  "title",
  "description",
  "projectId",
  "workspaceId",
  "parentId",
  "priority",
  "assignee",
  "agentProfileId",
  "status",
  "source",
  "externalId",
  "externalUrl",
  "branch",
  "kind",
  "acceptance",
  "writeScopes",
  "budgetUsd",
  "budgetTokens",
];

const UPDATE_TASK_FIELDS: readonly (keyof UpdateTaskRequest)[] = [
  "title",
  "description",
  "projectId",
  "workspaceId",
  "priority",
  "assignee",
  "status",
  "branch",
  "acceptance",
  "budgetUsd",
  "budgetTokens",
  "expectedRevision",
];

function pick<T extends object>(
  body: unknown,
  fields: readonly (keyof T)[]
): T {
  const source =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    const key = field as string;
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      picked[key] = source[key];
    }
  }
  return picked as T;
}

function tasks(): TaskService {
  return Service.get<TaskService>("harness-tasks");
}

/**
 * @description REST surface for the task board engine.
 * @summary Mounted at `/tasks`. Exposes create/list/patch plus the decomposition
 * and dependency operations that power the graph canvas. Every handler passes
 * the decaf request context so logging and authorization use the shared path.
 * @class TaskController
 * @category Tasks
 */
@Controller("tasks")
export class TaskController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly routing: TaskRoutingService
  ) {}

  /**
   * @description List tasks filtered by status, project, workspace, parent, or source.
   */
  @Get()
  list(
    @Query("status") status?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string,
    @Query("parentId") parentId?: string,
    @Query("source") source?: string
  ) {
    return tasks().list(
      {
        status: status as TaskStatus | undefined,
        projectId,
        workspaceId,
        parentId,
        source,
      },
      this.context
    );
  }

  /**
   * @description Create a task.
   */
  @Post()
  create(@Body() body: CreateTaskRequest) {
    return tasks().create(
      pick<CreateTaskRequest>(body, CREATE_TASK_FIELDS),
      this.context
    );
  }

  /**
   * @description Read one task.
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return tasks().get(id, this.context);
  }

  /**
   * @description Read the thread of one task, oldest first.
   */
  @Get(":id/thread")
  thread(@Param("id") id: string) {
    return tasks().thread(id, this.context);
  }

  /**
   * @description Add one message of the person to the thread of a task.
   * @throws {TaskError} (400) when the text is missing, empty or over 20000 characters.
   */
  @Post(":id/message")
  message(@Param("id") id: string, @Body() body: { text?: string }) {
    const text = body?.text;
    if (
      typeof text !== "string" ||
      !text.trim().length ||
      text.length > 20000
    ) {
      throw new TaskError("text must be between 1 and 20000 characters");
    }
    return tasks().say(
      {
        taskId: id,
        kind: "message",
        author: "person",
        text,
      },
      this.context
    );
  }

  /**
   * @description Patch mutable task fields; a changed status goes through the transition gate.
   */
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateTaskRequest) {
    return tasks().update(
      id,
      pick<UpdateTaskRequest>(body, UPDATE_TASK_FIELDS),
      this.context
    );
  }

  /**
   * @description Read the current route (agent, workflow, or chat) of a task.
   */
  @Get(":id/route")
  currentRoute(@Param("id") id: string) {
    return this.routing.current(id, this.context);
  }

  /**
   * @description Route a task to an agent, a workflow, or a chat.
   * @summary Idempotent: repeating the same target returns the existing link
   * unless `force` is set. References are validated before anything starts, and
   * an agent with a wide mode asks for the human credential (`401` without it).
   */
  @Post(":id/route")
  route(
    @Param("id") id: string,
    @Body() body: RouteTaskRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    return this.routing.route(
      id,
      { ...body, approve: personCheck(headers) },
      this.context
    );
  }

  /**
   * @description Clear every routing link on a task (unassign).
   */
  @Delete(":id/route")
  unroute(@Param("id") id: string) {
    return this.routing.unroute(id, this.context);
  }

  /**
   * @description Decompose a task into child tasks linked by `parentId`.
   */
  @Post(":id/decompose")
  decompose(@Param("id") id: string, @Body() body: DecomposeRequest) {
    return tasks().decompose(id, body, this.context);
  }

  /**
   * @description Apply a validated status transition.
   */
  @Post(":id/transition")
  transition(@Param("id") id: string, @Body() body: { status?: TaskStatus }) {
    return tasks().transition(
      id,
      (body?.status ?? "todo") as TaskStatus,
      this.context
    );
  }

  /**
   * @description List the tasks this task depends on.
   */
  @Get(":id/dependencies")
  dependencies(@Param("id") id: string) {
    return tasks().dependenciesOf(id, this.context);
  }

  /**
   * @description Replace the dependencies of a task, rejecting cycles.
   */
  @Post(":id/dependencies")
  setDependencies(
    @Param("id") id: string,
    @Body() body: { dependsOnTaskIds?: string[] }
  ) {
    return tasks().setDependencies(
      id,
      body?.dependsOnTaskIds ?? [],
      this.context
    );
  }
}
