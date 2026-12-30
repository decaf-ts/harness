/**
 * @module harness-genui/ui/plugin
 * @description The genui plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { GenuiSettings } from "../shared/models/GenuiSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/** The genui settings section. */
export class GenuiPlugin extends HarnessPlugin {
  readonly id = "genui";
  override readonly settingsGroup = "tools";
  override readonly settings = GenuiSettings;
  override readonly texts = { en, pt };

  /** `id` and `enabled` (the switch of the plugin) are not sent. */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    return super.saveSettings(
      api,
      Object.fromEntries(
        Object.entries(this.withDefaults(values, { fenceSection: "full" })).filter(
          ([key, value]) => key !== "id" && key !== "enabled" && value !== undefined && value !== null
        )
      )
    );
  }
}
