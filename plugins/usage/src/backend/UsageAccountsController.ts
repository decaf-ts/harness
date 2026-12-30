/**
 * @module harness-usage/backend/UsageAccountsController
 * @description The routes of the accounts.
 */
import "reflect-metadata";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { UsageAccount } from "../shared/accounts";
// Loading the module is what registers the service; a type import alone would not.
import "./UsageAccountsService";
import type { UsageAccountsService } from "./UsageAccountsService";

function usageAccounts(): UsageAccountsService {
  return Service.get<UsageAccountsService>("harness-usage-accounts");
}

/**
 * @description What is left in each registered provider
 * @summary Mounted at `/usage/accounts` only while the usage plugin is on, behind the same REST guard as
 * `/providers`. No answer carries a key.
 * @class UsageAccountsController
 */
@Controller("usage/accounts")
export class UsageAccountsController {
  static readonly description =
    "Balance and quota of every registered AI provider account.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Every account
   * @param {string} [refresh] - `1` asks the providers again.
   * @return {Promise<{ accounts: UsageAccount[] }>} empty while the providers plugin is off.
   */
  @Get()
  async list(@Query("refresh") refresh?: string): Promise<{ accounts: UsageAccount[] }> {
    return { accounts: await usageAccounts().accounts(refresh === "1", this.context) };
  }

  /**
   * @description One account
   * @param {string} id - the provider.
   * @param {string} [refresh] - `1` asks the provider again.
   * @return {Promise<UsageAccount>} the account.
   * @throws {NotFoundError} (404) when no provider that is on has this id.
   */
  @Get(":id")
  one(@Param("id") id: string, @Query("refresh") refresh?: string): Promise<UsageAccount> {
    return usageAccounts().account(id, refresh === "1", this.context);
  }
}
