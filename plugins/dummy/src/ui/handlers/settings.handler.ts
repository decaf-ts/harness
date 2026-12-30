/**
 * @module harness-dummy/ui/handlers/settings
 * @description How the fields of the layout are read and saved.
 */
import { HarnessSettingsHandler } from "@decaf-ts/harness-core/ui";
import type { HarnessPluginApi, HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { DummyPlugin } from "../plugin";

/**
 * The smallest handler: `load` and `save`, which are those of the plugin class, where the form of the model goes too. A copy changes
 * the names. Never write here the queue, the toast, a comparison with what is stored or the stop while the plugin is off: the base
 * does it for every plugin. Another behaviour after a save or a refusal is an override of `succeeded` or `failed`.
 */
export class DummySettingsHandler extends HarnessSettingsHandler {
  private readonly plugin = new DummyPlugin();

  load(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    return this.plugin.loadSettings(api);
  }

  save(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    return this.plugin.saveSettings(api, values);
  }
}
