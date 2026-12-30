import "reflect-metadata";
import { Body, Controller, Get, Headers, Put, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  BudgetsView,
  HarnessBudgetView,
} from "../models/budget.model";
import { BudgetService } from "../services/BudgetService";
import { actorOf } from "../services/ProjectActionsService";

@Controller("ai")
export class BudgetController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly budget: BudgetService
  ) {}

  @Get("budget")
  get(
    @Query("scope") scope?: string,
    @Query("projectId") projectId?: string,
    @Query("scopeId") scopeId?: string
  ): Promise<HarnessBudgetView> {
    return this.budget.get({ scope, projectId, scopeId }, this.context);
  }

  /**
   * @description Read the installation layer, every project with a limit and the alerts
   * @return {Promise<BudgetsView>} the layers and the alerts, the ones at `hard-stop` first.
   */
  @Get("budgets")
  budgets(): Promise<BudgetsView> {
    return this.budget.list(this.context);
  }

  /**
   * @description Store a budget layer and record who changed what
   * @param {unknown} body - the validated update body.
   * @param {ApprovalAccessHeaders} [headers] - request headers; `by` is `person` or `device:<label>`.
   * @return {Promise<HarnessBudgetView>} the recomputed view.
   */
  @Put("budget")
  update(
    @Body() body?: unknown,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<HarnessBudgetView> {
    return this.budget.update(body, actorOf(headers), this.context);
  }
}
