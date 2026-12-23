import "reflect-metadata";
import { Controller, Get, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { CostService, type CostTotals } from "../../core/cost/CostService";
import { CostRow } from "../../core/cost/CostRow";
import type { CostDay } from "../../core/cost/days";

// Core cannot import `expose`; a generated route would write calls around the service.
expose("never")(CostRow);

function costs(): CostService {
  return Service.get<CostService>("harness-cost");
}

/**
 * @description REST surface for AI usage and cost
 * @summary Mounted at `/ai`. Exposes the folded per-call cost rows and their
 * aggregate totals for the usage/cost screens, from memory, and the saved calls
 * of a range of days, which survive a restart. When cost tracking is disabled
 * (`HARNESS__AI__COST=false`) the service is never mounted, so every route
 * returns an empty result instead of failing a request.
 * @class CostController
 * @category Server
 */
@Controller("ai")
export class CostController {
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
