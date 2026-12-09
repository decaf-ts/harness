import "reflect-metadata";
import { Controller, Get, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { CostService, type CostTotals } from "../../core/cost/CostService";
import type { CostRow } from "../../core/cost/CostRow";

function costs(): CostService {
  return Service.get<CostService>("harness-cost");
}

/**
 * @description REST surface for AI usage and cost
 * @summary Mounted at `/ai`. Exposes the folded per-call cost rows and their
 * aggregate totals for the usage/cost screens. When the composable `cost`
 * bundle is disabled (`HARNESS__AI__COST=false`) the service is never mounted,
 * so both routes return an empty result instead of failing a request.
 * @class CostController
 * @category Server
 */
@Controller("ai")
export class CostController {
  /**
   * @description Read cost rows, optionally scoped to one session
   * @param {string} [sessionId] - only return rows recorded for this session.
   * @return {CostRow[]} the recorded cost rows.
   * @method
   * @memberOf CostController
   */
  @Get("cost")
  rows(@Query("sessionId") sessionId?: string): CostRow[] {
    return costs().rows(sessionId);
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
