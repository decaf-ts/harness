/**
 * @module harness-dummy/ui/plugin
 * @description The dummy plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { DummySettings } from "../shared/models/DummySettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { DummyPingPanel } from "./panels";

/** One tab in the right panel of the Workspace page, and the settings section. */
export class DummyPlugin extends HarnessPlugin {
  readonly id = "dummy";
  override readonly settings = DummySettings;
  override readonly panels = [DummyPingPanel];
  override readonly texts = { en, pt };

  /** The form gives text for every input: the number is converted here, and a blank one is left out. */
  override saveSettings(api: HarnessPluginApi, { reply, repeat }: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const blank = String(repeat ?? "").trim() === "";
    return super.saveSettings(api, { reply, ...(!blank && { repeat: Number(repeat) }) });
  }
}
