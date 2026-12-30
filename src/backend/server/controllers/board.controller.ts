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
import { DecafRequestContext, expose } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { BoardService } from "../../core/board/BoardService";
import type { BoardColumnService } from "../../core/board/BoardColumnService";
import type { BoardColumnDefinition } from "../../core/board/columns";
import { BoardColumnRow } from "../../core/board/models";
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
import { TASK_KINDS, type BoardView, type TaskStatus } from "../../core/task/types";
import { requestIsLimitedDevice } from "../auth/approval-access";
import { assertComputerOnly } from "../auth/limited-device";
import {
  agentModelOf,
  modelOfSession,
  withApprovalWaiting,
} from "./approval-waiting";

// Core cannot import `expose`; a generated route would write rows around the service.
expose("never")(BoardColumnRow);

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

function columns(): BoardColumnService {
  return Service.get<BoardColumnService>("harness-board-columns");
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
   * @description List the columns of the scope, hidden ones too, with their revision.
   * @param {string} [projectId] - project whose columns are asked; absent keeps the columns of all.
   * @return {Promise<{ columns: BoardColumnDefinition[] }>} the columns of the scope.
   */
  @Get("board/columns")
  async boardColumns(
    @Query("projectId") projectId?: string
  ): Promise<{ columns: BoardColumnDefinition[] }> {
    const scope = projectId && projectId.trim() ? { projectId: projectId.trim() } : {};
    return { columns: await columns().all(scope, this.context) };
  }

  /**
   * @description Create a column of a person in a project or for all.
   * @param {{ projectId?: string; title?: string; status?: TaskStatus; source?: string }} body - the column to create.
   * @param {ApprovalAccessHeaders} [headers] - request headers, checked for a limited device.
   * @return {Promise<BoardColumnDefinition>} the created column.
   */
  @Post("board/columns")
  createBoardColumn(
    @Body()
    body: {
      projectId?: string;
      title?: string;
      status?: TaskStatus;
      source?: string;
    },
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<BoardColumnDefinition> {
    assertComputerOnly(headers);
    return columns().create(
      {
        projectId: body?.projectId,
        title: body?.title as string,
        status: body?.status as TaskStatus,
        ...(body?.source !== undefined ? { source: body.source } : {}),
      },
      this.context
    );
  }

  /**
   * @description Store the order of the visible columns of the scope.
   * @param {{ projectId?: string; ids?: string[] }} body - the scope and the visible column ids in their new order.
   * @param {ApprovalAccessHeaders} [headers] - request headers, checked for a limited device.
   * @return {Promise<BoardColumnDefinition[]>} the visible columns in their new order.
   */
  @Put("board/columns/order")
  orderBoardColumns(
    @Body() body: { projectId?: string; ids?: string[] },
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<BoardColumnDefinition[]> {
    assertComputerOnly(headers);
    return columns().order(
      {
        projectId: body?.projectId,
        ids: Array.isArray(body?.ids) ? body.ids : [],
      },
      this.context
    );
  }

  /**
   * @description Change a column of the scope: rename, hide, give a source or undo what its row says.
   * @param {string} columnId - the column to change.
   * @param {{ projectId?: string; title?: string; hidden?: boolean; source?: string | null; expectedRevision?: number }} body - the fields to change and its scope.
   * @param {ApprovalAccessHeaders} [headers] - request headers, checked for a limited device.
   * @return {Promise<BoardColumnDefinition>} the column as it is now in the scope.
   */
  @Patch("board/columns/:columnId")
  changeBoardColumn(
    @Param("columnId") columnId: string,
    @Body()
    body: {
      projectId?: string;
      title?: string;
      hidden?: boolean;
      source?: string | null;
      expectedRevision?: number;
    },
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<BoardColumnDefinition> {
    assertComputerOnly(headers);
    return columns().change(columnId, body ?? {}, this.context);
  }

  /**
   * @description Remove a column of a person or reset a base or plugin column in the scope.
   * @param {string} columnId - the column to remove or reset.
   * @param {string} [projectId] - scope of the removal; absent is all.
   * @param {ApprovalAccessHeaders} [headers] - request headers, checked for a limited device.
   * @return {Promise<{ id: string; reset: boolean }>} the column id and whether it was reset instead of removed.
   */
  @Delete("board/columns/:columnId")
  removeBoardColumn(
    @Param("columnId") columnId: string,
    @Query("projectId") projectId?: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<{ id: string; reset: boolean }> {
    assertComputerOnly(headers);
    const scope =
      projectId && projectId.trim() ? { projectId: projectId.trim() } : {};
    return columns().remove(columnId, scope, this.context);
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
