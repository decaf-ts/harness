import type { CliUsage } from "../../shared/contracts";
import { cliProfileKey } from "../../shared/models/CliProfile";
import { CliUnansweredError, type CliService } from "../CliService";

/** How long an answer is reused without asking again. */
const REUSE_MS = 5 * 60_000;

/** The last answer of one login. */
interface Kept {
  account?: string;
  usage: CliUsage & { fetchedAt: number };
}

/**
 * @description The quota of the plan of each login
 * @summary The last answer of each profile is kept in memory only: after a restart there is none
 * until the CLI is asked.
 * @class CliQuota
 * @category Providers
 */
export class CliQuota {
  private readonly last = new Map<string, Kept>();
  /** The question in progress of each profile: a second caller waits for it. */
  private readonly asking = new Map<string, Promise<CliUsage>>();

  constructor(private readonly host: CliService) {}

  /**
   * @description Read the quota of a login
   * @summary An answer less than 5 minutes old is reused. Two calls at once ask once. When the
   * CLI cannot be asked (it fails, does not answer, or its login waits to be renewed) the last
   * answer is given as `stale`.
   * @param {string} cli - id of the CLI.
   * @param {Object} [options] - the profile, the default one when absent, and whether to ask again.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliUsage>} the quota; `unavailable` when it cannot be asked and none is kept.
   * @throws {ProviderNotFoundError} (404) for an unknown CLI or profile.
   * @throws {ProviderConflictError} (409) when the CLI is not installed or not signed in.
   */
  async read(
    cli: string,
    options: { profile?: string; refresh?: boolean } = {},
    ...args: any[]
  ): Promise<CliUsage> {
    const profile = options.profile ?? (await this.host.row(cli, ...args)).profile;
    const key = cliProfileKey(cli, profile);
    let ready: Awaited<ReturnType<CliService["ready"]>>;
    try {
      ready = await this.host.ready(cli, profile, ...args);
    } catch (error: unknown) {
      if (!(error instanceof CliUnansweredError)) throw error;
      return this.stale(key);
    }
    const { config, status } = ready;
    // Another login in the same profile: nothing of the earlier one is given.
    if (this.last.get(key)?.account !== status.account) this.last.delete(key);
    if (status.stale) return this.stale(key);
    const kept = this.last.get(key);
    if (kept && !options.refresh && Date.now() - kept.usage.fetchedAt < REUSE_MS) {
      return kept.usage;
    }
    let asked = this.asking.get(key);
    if (!asked) {
      // One question at a time to a login, the fetch of models included.
      asked = this.host
        .alone(`ask.${key}`, () => this.host.known(cli).driver.usage(config))
        .then((answer) => {
          const usage = { ...answer, fetchedAt: Date.now() };
          this.last.set(key, { account: status.account, usage });
          return usage;
        })
        // The reason is in the log of the process.
        .catch(() => this.stale(key))
        .finally(() => this.asking.delete(key));
      this.asking.set(key, asked);
    }
    return asked;
  }

  /** Drops every kept answer, as when the plugin is turned off. */
  forget(): void {
    this.last.clear();
  }

  private stale(key: string): CliUsage {
    const kept = this.last.get(key);
    return kept
      ? { ...kept.usage, stale: true }
      : { status: "unavailable", windows: [], stale: true };
  }
}
