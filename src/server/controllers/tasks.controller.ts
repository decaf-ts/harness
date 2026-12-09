import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { TaskService } from "../../core/task/TaskService";
import type {
  CreateTaskRequest,
  DecomposeRequest,
  TaskStatus,
  UpdateTaskRequest,
} from "../../core/task/types";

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
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List tasks filtered by status, project, parent, or source.
   */
  @Get()
  list(
    @Query("status") status?: string,
    @Query("projectId") projectId?: string,
    @Query("parentId") parentId?: string,
    @Query("source") source?: string
  ) {
    return tasks().list(
      {
        status: status as TaskStatus | undefined,
        projectId,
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
    return tasks().create(body, this.context);
  }

  /**
   * @description Read one task.
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return tasks().get(id, this.context);
  }

  /**
   * @description Patch mutable task fields; a changed status goes through the transition gate.
   */
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateTaskRequest) {
    return tasks().update(id, body ?? {}, this.context);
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
