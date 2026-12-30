import "reflect-metadata";
import { Body, Controller, Get, Headers, Param, Post, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { BoardService } from "../../core/board/BoardService";
import { BoardSourceRegistry } from "../../core/board/BoardSourceRegistry";
import type { SessionLogService } from "../../core/session/SessionLogService";
import { CostService } from "../../core/cost/CostService";
import {
  projectCost,
  rowsOfTree,
  sumCost,
  sumProjections,
  taskOfRow,
} from "../../core/task/cost";
import { taskMovable } from "../../core/task/moveTask";
import { orchestrationUsage } from "../../core/task/usage";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import { TaskService } from "../../core/task/TaskService";
import { TASK_KINDS, type BoardView } from "../../core/task/types";
import { requestIsLimitedDevice } from "../auth/approval-access";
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
   * @description What an orchestration spent, by task, by agent and by model
   * @summary Requires the id of the lead conversation; a conversation that is
   * unknown answers zeros. The calls are the stored ones (`CostService.all`),
   * the tasks are those of the conversation with their reports counted once,
   * and the sum is made by `orchestrationUsage`.
   * @param {string} [sessionId] - conversation of the lead.
   * @return {Promise<OrchestrationUsage>} grouped calls, tasks, finished count and cost of each finished task.
   */
  @Get("board/usage")
  async boardUsage(@Query("sessionId") sessionId?: string) {
    const id = typeof sessionId === "string" ? sessionId.trim() : "";
    if (!id) {
      throw new HarnessError("sessionId is required", "ValidationError", 400);
    }
    const sessions = Service.get<SessionLogService>("harness-sessions");
    try {
      await sessions.getSession(id, this.context);
    } catch (error: unknown) {
      if (error instanceof SessionNotFoundError) {
        return { rows: [], tasks: [], finished: 0 };
      }
      throw error;
    }
    const list = await tasks().list(
      { sessionId: id, kinds: TASK_KINDS },
      this.context
    );
    const reports = await tasks().countReports(
      list.map((task) => task.id),
      this.context
    );
    const rows = await Service.get<CostService>("harness-cost").all(
      this.context
    );
    return orchestrationUsage({ sessionId: id, rows, tasks: list, reports });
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
   * @description Project the task DAG for the optional project, workspace, conversation or subtree
   * @summary Fills each node with the cost of its own calls and the cost of its branch, from the
   * cost rows (a task that made no call has neither); with the projection of its branch (over every
   * task and every stored call, whatever the scope on screen, as the card estimates it), its
   * revision and whether it may be moved (`movable` is false for a limited device); with the sum
   * of the projections of the nodes with no parent as the projection of the whole graph.
   */
  @Get("graph")
  async graph(
    @Query("projectId") projectId?: string,
    @Query("workspaceId") workspaceId?: string,
    @Query("sessionId") sessionId?: string,
    @Query("rootId") rootId?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const view = await tasks().graph(
      { projectId, workspaceId, sessionId, rootId },
      this.context
    );
    const rows = await Service.get<CostService>("harness-cost").all(
      this.context
    );
    const all = await tasks().list({}, this.context);
    const now = Date.now();
    const byId = new Map(all.map((task) => [task.id, task]));
    const limited = requestIsLimitedDevice(headers);
    const nodes = view.nodes.map((node) => {
      const task = byId.get(node.id);
      const own = rows.filter((row) => taskOfRow(row, all) === node.id);
      const tree = rowsOfTree(node.id, rows, all);
      return {
        ...node,
        ...(own.length ? { cost: sumCost(own) } : {}),
        ...(tree.length ? { treeCost: sumCost(tree) } : {}),
        projection: projectCost(node.id, all, rows, now),
        revision: task?.revision ?? 0,
        movable: Boolean(task) && !limited && taskMovable(task!, all),
      };
    });
    const roots = nodes.filter((node) => !node.parentId);
    return {
      ...view,
      nodes,
      projection: sumProjections(roots.map((node) => node.projection)),
    };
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
