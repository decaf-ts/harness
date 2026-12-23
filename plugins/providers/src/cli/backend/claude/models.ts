import type { ProviderModelRecord } from "../../../shared/models/CustomProviderModel";
import type { CliConfig } from "../CliDriver";
import { notMade } from "../not-made";

/**
 * @description Ask the program for the models of the login
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<ProviderModelRecord[]>} the models, with the reasoning levels of each.
 * @throws {ProvidersError} (501) always, for now.
 * @function claudeModels
 * @category Providers
 */
export async function claudeModels(config: CliConfig): Promise<ProviderModelRecord[]> {
  void config;
  throw notMade("The model list of Claude Code");
}
