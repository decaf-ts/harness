/**
 * @module harness-memory/ui/plugin
 * @description The memory plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { MemorySettings } from "../shared/models/MemorySettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { MemoryInfoPanel } from "./panels";

/** Fields the form gives as text and the server takes as numbers. */
const NUMBERS = new Set(["maxProjectionCharacters", "maxSnapshotCharacters"]);

/** The memory settings section and its line of the session info box. */
export class MemoryPlugin extends HarnessPlugin {
  readonly id = "memory";
  override readonly settingsGroup = "agents";
  override readonly settings = MemorySettings;
  override readonly texts = { en, pt };
  override readonly panels = [MemoryInfoPanel];

  /** `id` and `enabled` (the switch of the plugin) are not sent; the numbers are required, so a blank one never reaches this save. */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    return super.saveSettings(
      api,
      Object.fromEntries(
        Object.entries(values)
          .filter(([key, value]) => key !== "id" && key !== "enabled" && value !== undefined && value !== null)
          .map(([key, value]) => [key, NUMBERS.has(key) && value !== "" ? Number(value) : value])
      )
    );
  }
}
