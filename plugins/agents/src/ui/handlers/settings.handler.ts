/**
 * @module harness-agents/ui/handlers/settings.handler
 * @description How the cards of the Limits tab read and save `AgentsSettings`.
 */
import { inject } from "@angular/core";
import { HarnessSettingsHandler } from "@decaf-ts/harness-core/ui";
import type { HarnessPluginApi, HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";

/**
 * @description Handler of the Limits cards
 * @summary Reads `GET /agents/settings` and saves the fields that changed through
 * `PUT /agents/settings`. The form gives text for each number: a blank one is left out, and the
 * rest become numbers. A refusal of the server (bounds or the ceiling of the operator) names the
 * field and the base shows it under it.
 * @class AgentsSettingsHandler
 * @extends HarnessSettingsHandler
 */
export class AgentsSettingsHandler extends HarnessSettingsHandler {
  private readonly transport = inject(AGENTS_TRANSPORT);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- given by the base
  override load(_api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    return this.transport.settings().then((values) => ({ ...values }));
  }

  override async save(_api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const patch: Record<string, number> = {};
    for (const [field, value] of Object.entries(values)) {
      if (field === "id" || value === null || value === undefined || String(value).trim() === "") continue;
      patch[field] = Number(value);
    }
    const saved = await this.transport.saveSettings(patch);
    return { ...saved };
  }
}
