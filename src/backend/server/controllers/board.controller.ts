import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { BoardService } from "../../core/board/BoardService";
import { BoardSourceRegistry } from "../../core/board/BoardSourceRegistry";
import type { SessionLogService } from "../../core/session/SessionLogService";
import { TaskService } from "../../core/task/TaskService";
import type { BoardView } from "../../core/task/types";
import {
  agentModelOf,
  modelOfSession,
  withApprovalWaiting,
} from "./approval-waiting";

function board(): BoardService {
  return Service.get<BoardService>("harness-board");
}

async function boardWithApprovals(
  view: BoardView,
  sessionId?: string,
  context?: DecafRequestContext
): Promise<BoardView> {
  const columns = await Promise.all(
    view.columns.map(async (column) => ({
      ...column,
      tasks: await Promise.all(
        column.tasks.map((task) => withApprovalWaiting(task))
      ),
    }))
  );
  if (!sessionId) return { ...view, columns };
  const model = await modelOfSession(sessionId);
  if (!model) return { ...view, columns };
  let agentProfileId: string | undefined;
  try {
    const session = await Service.get<SessionLogService>(
      "harness-sessions"
    ).getSession(sessionId, context);
    agentProfileId = session?.agentProfileId;
  } catch {
    agentProfileId = undefined;
  }
  if (!agentProfileId) {
    for (const column of view.columns) {
      for (const task of column.tasks) {
        if (!task.parentId && task.sessionId === sessionId) {
          agentProfileId = task.agentProfileId;
        }
      }
    }
  }
  const agentModel = agentProfileId
    ? await agentModelOf(agentProfileId, model)
    : undefined;
  return {
    ...view,
    columns,
    lead: { model, ...(agentModel ? { agentModel } : {}) },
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
   * @description Aggregate board view for the optional project, workspace or conversation.
   */
  @Get("board")
  async view(
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string,
    @Query("sessionId") sessionId?: string
  ) {
    return boardWithApprovals(
      await board().view({ projectId, workspaceId, sessionId }, this.context),
      sessionId,
      this.context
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
