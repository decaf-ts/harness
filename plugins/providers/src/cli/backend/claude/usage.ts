import type { CliUsage } from "../../shared/contracts";
import type { CliConfig } from "../CliDriver";
import { notMade } from "../not-made";

/**
 * @description Ask the program for the quota of the plan of the login
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<CliUsage>} the quota.
 * @throws {ProvidersError} (501) always, for now.
 * @function claudeUsage
 * @category Providers
 */
export async function claudeUsage(config: CliConfig): Promise<CliUsage> {
  void config;
  throw notMade("The quota of Claude Code");
}
