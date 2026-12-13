import "reflect-metadata";
import { Body, Controller, Get, Put, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { HarnessBudgetView } from "../models/budget.model";
import { BudgetService } from "../services/BudgetService";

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

  @Put("budget")
  update(@Body() body?: unknown): Promise<HarnessBudgetView> {
    return this.budget.update(body, this.context);
  }
}
