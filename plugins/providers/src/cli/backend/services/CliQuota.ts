import type { CliUsage } from "../../shared/contracts";
import type { CliService } from "../CliService";

/**
 * @description The quota of the plan of each login
 * @class CliQuota
 * @category Providers
 */
export class CliQuota {
  constructor(private readonly host: CliService) {}

  /**
   * @description Read the quota of a login
   * @summary Asks the program each time: no answer is kept yet, so `refresh` changes nothing.
   * @param {string} cli - id of the CLI.
   * @param {Object} [options] - the profile, the default one when absent, and whether to ask again.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliUsage>} the quota; `unavailable` while the login waits to be renewed.
   * @throws {ProviderConflictError} (409) when the CLI is not installed or not signed in.
   */
  async read(
    cli: string,
    options: { profile?: string; refresh?: boolean } = {},
    ...args: any[]
  ): Promise<CliUsage> {
    const { config, status } = await this.host.ready(cli, options.profile, ...args);
    if (status.stale) return { status: "unavailable", windows: [], stale: true };
    return this.host.known(cli).driver.usage(config);
  }
}
