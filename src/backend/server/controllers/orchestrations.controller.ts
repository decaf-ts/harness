import "reflect-metadata";
import { Body, Controller, Get, Headers, Post, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import { ComputerOnlyError, HarnessError } from "../../../shared/errors";
import { personCheck, requestIsLimitedDevice } from "../auth/approval-access";
import type { CostService } from "../../core/cost/CostService";
import type { AgentHierarchyService } from "../../core/hierarchy/AgentHierarchyService";
import {
  orchestrationRows,
  orderedOrchestrations,
} from "../../core/task/history";
import type { TaskService } from "../../core/task/TaskService";
import type { SessionLogService } from "../../core/session/SessionLogService";
import {
  SessionsApiService,
  type CreateOrchestrationBody,
} from "../services/SessionsApiService";

const ORCHESTRATION_FIELDS: readonly (keyof CreateOrchestrationBody)[] = [
  "sessionId",
  "workspaceId",
  "teamId",
  "worktrees",
  "title",
];

function pick(body: unknown): CreateOrchestrationBody {
  const source =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const picked: Record<string, unknown> = {};
  for (const field of ORCHESTRATION_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      picked[field] = source[field];
    }
  }
  return picked as unknown as CreateOrchestrationBody;
}

/**
 * @description REST surface for the conversations of the leads of teams
 * @summary Mounted at `/orchestrations`. A limited remote device is refused
 * on create; it may read the list. A person opens the conversation of the lead
 * and the human check of a wide agent goes through `personCheck`.
 * @class OrchestrationsController
 * @category Server
 */
@Controller("orchestrations")
export class OrchestrationsController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Open the conversation of the lead of a team, or answer the one in use.
   * @param {CreateOrchestrationBody} body - session id, workspace, team and optional choices.
   * @param {ApprovalAccessHeaders} [headers] - human credential of the person.
   * @returns {Promise<Session>} the orchestration conversation.
   */
  @Post()
  create(
    @Body() body: CreateOrchestrationBody,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    if (requestIsLimitedDevice(headers)) {
      throw new ComputerOnlyError(
        "This action is not open to a remote device"
      );
    }
    return Service.get<SessionsApiService>(
      "harness-session-api"
    ).createOrchestration(pick(body), personCheck(headers), this.context);
  }

  /**
   * @description The past orchestrations of a workspace, the newest first, by page
   * @summary `page` starts at 1; `limit` goes from 1 to 100 and is 10 when
   * absent. The archived ones are answered too. The tasks of the page are read
   * once for all and the stored calls once; a team that was deleted has no
   * name.
   * @param {string} [workspaceId] - workspace of the page.
   * @param {string} [page] - page from 1.
   * @param {string} [limit] - rows from 1 to 100.
   * @return {Promise<{ rows: OrchestrationRow[]; total: number }>} the rows of the page and how many there are.
   */
  @Get()
  async list(
    @Query("workspaceId") workspaceId?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ) {
    const workspace =
      typeof workspaceId === "string" ? workspaceId.trim() : "";
    if (!workspace) {
      throw new HarnessError("workspaceId is required", "ValidationError", 400);
    }
    const pageNumber = page === undefined || page === "" ? 1 : Number(page);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      throw new HarnessError(
        "page must be a whole number from 1",
        "ValidationError",
        400
      );
    }
    const limitNumber =
      limit === undefined || limit === "" ? 10 : Number(limit);
    if (
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      throw new HarnessError(
        "limit must be a whole number from 1 to 100",
        "ValidationError",
        400
      );
    }
    const ordered = orderedOrchestrations(
      await Service.get<SessionLogService>("harness-sessions").listSessions(
        this.context
      ),
      workspace
    );
    const pageSessions = ordered.slice(
      (pageNumber - 1) * limitNumber,
      pageNumber * limitNumber
    );
    if (!pageSessions.length) return { rows: [], total: ordered.length };
    const tasks = await Service.get<TaskService>("harness-tasks").list(
      { sessionIds: pageSessions.map((session) => session.sessionId) },
      this.context
    );
    const rows = await Service.get<CostService>("harness-cost").all(
      this.context
    );
    const teams = await Service.get<AgentHierarchyService>(
      "harness-agent-hierarchies"
    ).list({}, this.context);
    const teamNames = new Map(teams.map((team) => [team.id, team.name]));
    return {
      rows: orchestrationRows({ sessions: pageSessions, tasks, rows, teamNames }),
      total: ordered.length,
    };
  }
}
