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

/** What this plugin asks of the CLIs installed on this computer, a part of the providers plugin. */
interface CliSource {
  /** Throws while the providers plugin is off. */
  readonly processes: unknown;
  list(
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; label: string; on: boolean; installed: boolean; signedIn: boolean; stale?: boolean }[]>;
  quota: {
    read(
      id: string,
      options: { refresh?: boolean },
      ...args: MaybeContextualArg<any>
    ): Promise<Pick<UsageAccount, "plan" | "windows" | "fetchedAt" | "stale"> & { status: AccountStatus }>;
  };
}

type Cli = Awaited<ReturnType<CliSource["list"]>>[number];

/** End of the account id of a CLI: the id of the provider of its models, which no user provider may take. */
const CLI_SUFFIX = "-cli";

/** The CLIs; none when the providers plugin was never loaded or is off. */
function clis(): CliSource | undefined {
  try {
    const source = Service.get("harness-cli") as unknown as CliSource;
    void source.processes;
    return source;
  } catch {
    return undefined;
  }
}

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
 * @description Joins the registered providers and the CLIs that are on, and reads what is left in each
 * @summary The providers plugin makes the request and keeps the answers; this service only chooses the
 * reader by host, so a provider without one gets no request. A CLI is asked for its quota through its
 * own program, with no request to a provider.
 * @class UsageAccountsService
 * @extends Service
 */
@service("harness-usage-accounts")
export class UsageAccountsService extends Service {
  /**
   * @description Every account
   * @param {boolean} refresh - ask again even with a recent answer; a wait a provider asked for still holds.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<UsageAccount[]>} one for each provider and each CLI that is on; none while their
   * plugin is off.
   * @throws when the providers cannot be read from the store.
   * @method
   */
  async accounts(refresh: boolean, ...args: MaybeContextualArg<any>): Promise<UsageAccount[]> {
    const { log } = (await this.logCtx(args, "accounts", true)).for(this.accounts);
    const source = providers();
    if (!source) return [];
    const list = await source.accounts(...args);
    const accounts = await Promise.all([
      ...list.map((provider) => this.read(source, provider, refresh, args)),
      this.programs(refresh, args),
    ]);
    const found = accounts.flat().filter((account) => account !== undefined);
    log.debug(`Read ${found.length} accounts`);
    return found;
  }

  /**
   * @description One account, without asking the other providers
   * @param {string} id - the provider, or `<cli>-cli` for a CLI.
   * @param {boolean} refresh - ask again even with a recent answer.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<UsageAccount>} the account.
   * @throws {NotFoundError} when no provider or CLI that is on has this id.
   * @method
   */
  async account(id: string, refresh: boolean, ...args: MaybeContextualArg<any>): Promise<UsageAccount> {
    const { log } = (await this.logCtx(args, "account", true)).for(this.account);
    const source = providers();
    const provider = source && (await source.accounts(...args)).find((entry) => entry.id === id);
    const account = provider
      ? await this.read(source, provider, refresh, args)
      : (await this.programs(refresh, args, id))[0];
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

  /**
   * The accounts of the CLIs that are on, or of the one with `only` as its account id. A CLI that
   * cannot be asked is still listed, with why, and never fails the list of the others.
   */
  private async programs(refresh: boolean, args: MaybeContextualArg<any>, only?: string): Promise<UsageAccount[]> {
    // Another id is of no CLI: none is asked.
    if (only !== undefined && !only.endsWith(CLI_SUFFIX)) return [];
    const { log } = (await this.logCtx(args, "accounts", true)).for(this.accounts);
    const source = clis();
    if (!source) return [];
    let list: Cli[];
    try {
      list = await source.list(...args);
    } catch (error: unknown) {
      log.warn(`The CLIs could not be listed: ${(error as Error).message}`);
      return [];
    }
    const wanted = list.filter((cli) => cli.on && (only === undefined || only === `${cli.id}${CLI_SUFFIX}`));
    return Promise.all(wanted.map((cli) => this.program(source, cli, refresh, args)));
  }

  private async program(
    source: CliSource,
    { id, label, installed, signedIn, stale }: Cli,
    refresh: boolean,
    args: MaybeContextualArg<any>
  ): Promise<UsageAccount> {
    const account = { id: `${id}${CLI_SUFFIX}`, label, kind: "cli" as const };
    const none = { ...account, alert: "normal" as const, stale: false };
    if (!installed) return { ...none, status: "unavailable" };
    // A stale state does not say the login is gone.
    if (!signedIn && !stale) return { ...none, status: "unauthorized" };
    try {
      const { status, plan, windows, fetchedAt, stale: old } = await source.quota.read(id, { refresh }, ...args);
      return {
        ...account,
        status,
        ...(plan ? { plan } : {}),
        ...(windows?.length ? { windows } : {}),
        alert: accountAlert(undefined, windows),
        ...(fetchedAt ? { fetchedAt } : {}),
        stale: old,
      };
    } catch (error: unknown) {
      const { log } = (await this.logCtx(args, "account", true)).for(this.account);
      log.warn(`The quota of "${account.id}" could not be read: ${(error as Error).message}`);
      return { ...none, status: "unavailable" };
    }
  }
}
