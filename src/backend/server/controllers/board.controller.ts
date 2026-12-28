import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { BoardService } from "../../core/board/BoardService";
import { BoardSourceRegistry } from "../../core/board/BoardSourceRegistry";
import { TaskService } from "../../core/task/TaskService";
import type { InteractionService } from "../../core/interaction/InteractionService";
import type { BoardView, TaskView } from "../../core/task/types";

function board(): BoardService {
  return Service.get<BoardService>("harness-board");
}

function withApprovalWaiting(task: TaskView): TaskView {
  if (!task.sessionId) return { ...task, approvalWaiting: false };
  let waiting: boolean;
  try {
    waiting = Service.get<InteractionService>("harness-interactions")
      .answerable(task.sessionId)
      .some((item) => item.kind === "approval");
  } catch {
    waiting = false;
  }
  return { ...task, approvalWaiting: waiting };
}

function boardWithApprovals(view: BoardView): BoardView {
  return {
    ...view,
    columns: view.columns.map((column) => ({
      ...column,
      tasks: column.tasks.map(withApprovalWaiting),
    })),
  };
}

function sources(): BoardSourceRegistry {
  return Service.get<BoardSourceRegistry>("harness-board-sources");
}

function tasks(): TaskService {
  return Service.get<TaskService>("harness-tasks");
}

/**
 * @description REST surface for the board and task graph.
 * @summary Mounted at `/board` (aggregate columns + sources + intake) and
 * `/graph` (task DAG projection + cycle validation). Intake for `jira` and
 * `github` exists only while the corresponding board-source plugin is enabled,
 * because the plugin owns the {@link BoardSourceRegistry} registration.
 * @class BoardController
 * @category Board
 */
@Controller()
export class BoardController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Aggregate board view for the optional project and workspace.
   */
  @Get("board")
  async view(
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return boardWithApprovals(
      await board().view({ projectId, workspaceId }, this.context)
    );
  }

  /**
   * @description List registered board sources as public descriptors.
   */
  @Get("board/sources")
  listSources() {
    return sources().list();
  }

  /**
   * @description Pull external items from one board source and upsert them by `(source, externalId)`.
   */
  @Post("board/intake/:sourceId")
  intake(
    @Param("sourceId") sourceId: string,
    @Query("organizationId") organizationId?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return board().intake(
      sourceId,
      { organizationId, projectId, workspaceId },
      this.context
    );
  }

  /**
   * @description Resolve the effective integration binding for a board source.
   */
  @Get("board/sources/:sourceId/effective")
  effectiveSource(
    @Param("sourceId") sourceId: string,
    @Query("organizationId") organizationId?: string,
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return board().effectiveIntegration(
      sourceId,
      { organizationId, projectId, workspaceId },
      this.context
    );
  }

  /**
   * @description Project the task DAG for the optional project and workspace.
   */
  @Get("graph")
  graph(
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string
  ) {
    return tasks().graph({ projectId, workspaceId }, this.context);
  }

  /**
   * @description Validate a proposed directed edge set for cycles.
   */
  @Post("graph/validate")
  validate(@Body() body: { edges?: Array<{ from?: string; to?: string }> }) {
    const edges = (body?.edges ?? [])
      .filter((edge) => edge && edge.from && edge.to)
      .map((edge) => ({ from: String(edge.from), to: String(edge.to) }));
    return tasks().validateEdges(edges);
  }
}
