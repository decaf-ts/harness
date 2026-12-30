import "reflect-metadata";
import { Controller, Get, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { CostService, type CostTotals } from "../../core/cost/CostService";
import { CostRow } from "../../core/cost/CostRow";
import type { CostDay, CostGroup } from "../../core/cost/days";
import { CostReportService, type CostReportAgents, type CostReportNames, type CostReportSessionsPage, type CostReportStatement } from "../services/CostReportService";

// Core cannot import `expose`; a generated route would write calls around the service.
expose("never")(CostRow);

function costs(): CostService {
  return Service.get<CostService>("harness-cost");
}

/**
 * @description REST surface for AI usage and cost
 * @summary Mounted at `/ai`. Exposes the folded per-call cost rows and their
 * aggregate totals for the usage/cost screens, from memory, and the saved calls
 * of a range of days, which survive a restart: the calls themselves, the equal
 * calls added up, and one page of them. When cost tracking is disabled
 * (`HARNESS__AI__COST=false`) the service is never mounted, so every route
 * returns an empty result instead of failing a request.
 * @class CostController
 * @category Server
 */
@Controller("ai")
export class CostController {
  constructor(private readonly reports: CostReportService) {}

  /**
   * @description Read cost rows, optionally scoped to one session
   * @summary Without `from` and `to`, the rows in memory; with them, the saved
   * calls of those local days of the server, both included.
   * @param {string} [sessionId] - only return rows recorded for this session.
   * @param {string} [from] - first day, `YYYY-MM-DD`.
   * @param {string} [to] - last day, `YYYY-MM-DD`.
   * @return {CostRow[] | Promise<CostRow[]>} the recorded cost rows.
   * @throws {HarnessError} (400) when only one day is given, a day is not real or
   * `from` is after `to`.
   * @method
   * @memberOf CostController
   */
  @Get("cost")
  rows(
    @Query("sessionId") sessionId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ): CostRow[] | Promise<CostRow[]> {
    return from === undefined && to === undefined
      ? costs().rows(sessionId)
      : costs().saved(from, to, sessionId);
  }

  /**
   * @description Read the saved calls of a range of local days that are equal where the screens group them
   * @param {string} from - first day, `YYYY-MM-DD`.
   * @param {string} to - last day, included, `YYYY-MM-DD`.
   * @return {Promise<{ groups: CostGroup[] }>} the calls added up by day, project, task, agent, provider,
   * model, currency and known price, each in the shape of one call with `calls`.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @method
   * @memberOf CostController
   */
  @Get("cost/groups")
  async groups(
    @Query("from") from: string,
    @Query("to") to: string
  ): Promise<{ groups: CostGroup[] }> {
    return { groups: await costs().groups(from, to) };
  }

  /**
   * @description Read one page of the saved calls of a range of local days, the most recent first
   * @param {string} from - first day, `YYYY-MM-DD`.
   * @param {string} to - last day, included, `YYYY-MM-DD`.
   * @param {string} [page] - page number from 1; 1 when absent.
   * @param {string} [limit] - calls per page from 1 to 600; 50 when absent.
   * @param {string} [sessionId] - only the calls of this conversation.
   * @return {Promise<{ rows: CostRow[], total: number }>} this page's calls and how many the range has.
   * @throws {HarnessError} (400) when a day is missing or not real, `from` is after `to`, or `page` or `limit`
   * is not a whole number in range.
   * @method
   * @memberOf CostController
   */
  @Get("cost/page")
  page(
    @Query("from") from: string,
    @Query("to") to: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("sessionId") sessionId?: string
  ): Promise<{ rows: CostRow[]; total: number }> {
    return costs().page(from, to, page, limit, sessionId);
  }

  /**
   * @description Read the conversations of a range of local days with what each one cost, the most expensive first
   * @param {string} from - first day, `YYYY-MM-DD`.
   * @param {string} to - last day, included, `YYYY-MM-DD`.
   * @param {string} [projectId] - only the conversations with calls of this project.
   * @param {string} [page] - page number from 1; 1 when absent.
   * @param {string} [limit] - conversations per page from 1 to 100; 50 when absent.
   * @return {Promise<CostReportSessionsPage>} the page of conversations and how many the range has.
   * @throws {HarnessError} (400) when a day is missing or not real, `from` is after `to`, or `page` or `limit`
   * is not a whole number in range.
   * @method
   * @memberOf CostController
   */
  @Get("cost/sessions")
  sessions(
    @Query("from") from: string,
    @Query("to") to: string,
    @Query("projectId") projectId?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string
  ): Promise<CostReportSessionsPage> {
    return this.reports.sessions({ from, to, projectId, page, limit });
  }

  /**
   * @description Read the agents of a range of local days with what each one cost, its finished tasks and what trying again cost
   * @param {string} from - first day, `YYYY-MM-DD`.
   * @param {string} to - last day, included, `YYYY-MM-DD`.
   * @return {Promise<CostReportAgents>} one line for each agent, the most expensive first.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @method
   * @memberOf CostController
   */
  @Get("cost/agents")
  async agents(
    @Query("from") from: string,
    @Query("to") to: string
  ): Promise<CostReportAgents> {
    return { agents: await this.reports.agents({ from, to }) };
  }

  /**
   * @description Read the tokens and the cost of each local day of the server
   * @param {string} from - first day, `YYYY-MM-DD`.
   * @param {string} to - last day, included, `YYYY-MM-DD`.
   * @param {string} [provider] - only the calls of this provider.
   * @return {Promise<{ days: CostDay[] }>} the days that have saved calls.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @method
   * @memberOf CostController
   */
  @Get("cost/days")
  async days(
    @Query("from") from: string,
    @Query("to") to: string,
    @Query("provider") provider?: string
  ): Promise<{ days: CostDay[] }> {
    return { days: await costs().days(from, to, provider) };
  }

  /**
   * @description Read the names of the projects, tasks and agents that have calls in a range of local days
   * @param {string} from - first day, `YYYY-MM-DD`.
   * @param {string} to - last day, included, `YYYY-MM-DD`.
   * @return {Promise<CostReportNames>} the names by id; an id with no row has no entry.
   * @throws {HarnessError} (400) when a day is missing or not real, or `from` is after `to`.
   * @method
   * @memberOf CostController
   */
  @Get("cost/names")
  names(
    @Query("from") from: string,
    @Query("to") to: string
  ): Promise<CostReportNames> {
    return this.reports.names(from, to);
  }

  /**
   * @description Read the statement of one month: one line for each project and currency, and the total of each currency
   * @param {string} month - the month as `YYYY-MM`, not after the present one.
   * @return {Promise<CostReportStatement>} the lines, by project name with the calls of no project last, and the totals by currency.
   * @throws {HarnessError} (400) when `month` is missing, not a real month, or after the present month.
   * @method
   * @memberOf CostController
   */
  @Get("cost/statement")
  statement(@Query("month") month: string): Promise<CostReportStatement> {
    return this.reports.statement(month);
  }

  /**
   * @description Read aggregate cost totals, optionally scoped to one session
   * @param {string} [sessionId] - only aggregate rows for this session.
   * @return {CostTotals} the aggregate totals.
   * @method
   * @memberOf CostController
   */
  @Get("cost/totals")
  totals(@Query("sessionId") sessionId?: string): CostTotals {
    return costs().totals(sessionId);
  }
}
