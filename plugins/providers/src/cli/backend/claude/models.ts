import type { ProviderModelRecord } from "../../../shared/models/CustomProviderModel";
import type { CliConfig } from "../CliDriver";
import { askClaude } from "./control";

/** Longest id or name kept of what the program says. */
const MAX_TEXT = 200;

/**
 * @description Ask the program for the models of the login
 * @summary Sends no message to a model. A model has the reasoning levels the program announces
 * for it, and none when it announces none; every model reads images.
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<ProviderModelRecord[]>} the models, with the reasoning levels of each.
 * @throws {ProvidersError} (503) when the program cannot be asked.
 * @function claudeModels
 * @category Providers
 */
export async function claudeModels(config: CliConfig): Promise<ProviderModelRecord[]> {
  const listed = await askClaude(config, "models", (query) => query.supportedModels());
  const models = new Map<string, ProviderModelRecord>();
  for (const { value, displayName, supportedEffortLevels } of listed) {
    const id = value?.slice(0, MAX_TEXT);
    if (!id) continue;
    models.set(id, {
      id,
      ...(displayName ? { name: displayName.slice(0, MAX_TEXT) } : {}),
      vision: true,
      ...(supportedEffortLevels?.length
        ? { reasoningEfforts: [...supportedEffortLevels] }
        : {}),
    });
  }
  return [...models.values()];
}
