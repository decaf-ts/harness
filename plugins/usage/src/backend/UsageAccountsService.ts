/**
 * @module harness-usage/backend/UsageAccountsService
 * @description What is left in each account.
 */
import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type {
  AccountAlert,
  AccountStatus,
  UsageAccount,
  UsageBalance,
  UsageWindow,
} from "../shared/accounts";
import { readerFor } from "./readers/index";

/** What this plugin asks of the providers plugin, without importing it. It never gives the key. */
interface AccountSource {
  accounts(...args: MaybeContextualArg<any>): Promise<{ id: string; label: string; host: string }[]>;
  queryAccount(
    id: string,
    query: { path: string; auth?: "bearer" | "raw"; refresh?: boolean },
    ...args: MaybeContextualArg<any>
  ): Promise<{ status: AccountStatus; body?: unknown; fetchedAt?: number; stale: boolean }>;
}

type Provider = Awaited<ReturnType<AccountSource["accounts"]>>[number];

/** The providers plugin; none when it was never loaded. Off, it lists nothing. */
function providers(): AccountSource | undefined {
  try {
    return Service.get("harness-providers") as unknown as AccountSource;
  } catch {
    return undefined;
  }
}

/**
 * @description How close an account is to its end
 * @summary The window with the least left decides; without windows, the balance. 5% or less is critical
 * and 20% or less a warning; for a balance, 5 and 20 in CNY, 1 and 5 in any other currency.
 * @param {UsageBalance} [balance] - the money or credit left.
 * @param {UsageWindow[]} [windows] - the quotas.
 * @return {AccountAlert} `normal` when there is neither.
 * @function accountAlert
 */
export function accountAlert(balance?: UsageBalance, windows?: UsageWindow[]): AccountAlert {
  let left: number;
  let limits = [5, 20];
  if (windows?.length) left = Math.min(...windows.map((window) => window.remainingPercent));
  else if (balance) {
    left = balance.remaining;
    if (balance.currency.toUpperCase() !== "CNY") limits = [1, 5];
  } else return "normal";
  return left <= limits[0] ? "critical" : left <= limits[1] ? "warning" : "normal";
}

/**
 * @description Joins the registered providers and reads what is left in each
 * @summary The providers plugin makes the request and keeps the answers; this service only chooses the
 * reader by host, so a provider without one gets no request.
 * @class UsageAccountsService
 * @extends Service
 */
@service("harness-usage-accounts")
export class UsageAccountsService extends Service {
  /**
   * @description Every account
   * @param {boolean} refresh - ask again even with a recent answer; a wait a provider asked for still holds.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<UsageAccount[]>} one for each provider that is on; none while their plugin is off.
   * @throws when the providers cannot be read from the store.
   * @method
   */
  async accounts(refresh: boolean, ...args: MaybeContextualArg<any>): Promise<UsageAccount[]> {
    const { log } = (await this.logCtx(args, "accounts", true)).for(this.accounts);
    const source = providers();
    if (!source) return [];
    const list = await source.accounts(...args);
    // The accounts of kind "cli" join this list.
    const accounts = await Promise.all(list.map((provider) => this.read(source, provider, refresh, args)));
    log.debug(`Read ${list.length} accounts`);
    return accounts.filter((account) => account !== undefined);
  }

  /**
   * @description One account, without asking the other providers
   * @param {string} id - the provider.
   * @param {boolean} refresh - ask again even with a recent answer.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<UsageAccount>} the account.
   * @throws {NotFoundError} when no provider that is on has this id.
   * @method
   */
  async account(id: string, refresh: boolean, ...args: MaybeContextualArg<any>): Promise<UsageAccount> {
    const { log } = (await this.logCtx(args, "account", true)).for(this.account);
    const source = providers();
    const provider = source && (await source.accounts(...args)).find((entry) => entry.id === id);
    const account = provider && (await this.read(source, provider, refresh, args));
    if (!account) throw new NotFoundError(`No account "${id}"`);
    log.debug(`Read the account "${id}"`, { status: account.status });
    return account;
  }

  private async read(
    source: AccountSource,
    { id, label, host }: Provider,
    refresh: boolean,
    args: MaybeContextualArg<any>
  ): Promise<UsageAccount | undefined> {
    const account = { id, label, kind: "key" as const };
    const reader = readerFor(host);
    if (!reader) return { ...account, status: "unsupported", alert: "normal", stale: false };
    let answer: Awaited<ReturnType<AccountSource["queryAccount"]>>;
    try {
      answer = await source.queryAccount(id, { path: reader.path, auth: reader.auth, refresh }, ...args);
    } catch (error: unknown) {
      // Turned off or removed since it was listed.
      if ((error as { code?: unknown }).code === 404) return undefined;
      throw error;
    }
    // After a failure the body is the last good one.
    const reading = answer.body === undefined ? undefined : reader.read(answer.body);
    return {
      ...account,
      ...reading,
      status: answer.status === "ok" && !reading ? "unreadable" : answer.status,
      alert: accountAlert(reading?.balance, reading?.windows),
      ...(reading ? { fetchedAt: answer.fetchedAt } : {}),
      stale: !!reading && answer.stale,
    };
  }
}
