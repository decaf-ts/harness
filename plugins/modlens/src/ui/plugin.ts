/**
 * @module harness-modlens/ui/plugin
 * @description The modlens plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { inject } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { SELECT_DEFAULT_VALUE } from "@decaf-ts/harness-plugin-sdk/utils";
import { ModlensSettings, setModlensProviderOptions } from "../shared/models/ModlensSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";

/** Fields the form gives as text and the server takes as numbers. */
const NUMBERS = new Set(["timeoutMs", "maxImageBytes"]);

/** The modlens settings section. */
export class ModlensPlugin extends HarnessPlugin {
  readonly id = "modlens";
  override readonly settingsGroup = "agents";
  override readonly settings = ModlensSettings;
  override readonly texts = { en, pt };

  /** Translates the text of the default provider entry. */
  private translate?: TranslateService;

  override start(): void {
    this.translate = inject(TranslateService);
  }

  /** The select is always filled: an empty provider is its default entry. */
  override async loadSettings(api: HarnessPluginApi): Promise<HarnessPluginSettings> {
    const stored = await super.loadSettings(api);
    const key = "settings.modlens.provider.default";
    // `get` waits for a catalogue still loading; a missing text comes back as the key.
    const text = await new Promise<unknown>((resolve) =>
      this.translate ? this.translate.get(key).subscribe(resolve) : resolve(undefined)
    );
    setModlensProviderOptions(
      typeof text === "string" && text !== key ? text : "Default",
      String(stored["provider"] ?? "")
    );
    return { ...stored, provider: stored["provider"] || SELECT_DEFAULT_VALUE };
  }

  /**
   * `id` and `enabled` (the switch of the plugin) are not sent, the default provider goes as empty,
   * and the numbers are required, so a blank one never reaches this save.
   */
  override async saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const saved = await super.saveSettings(
      api,
      Object.fromEntries(
        Object.entries(this.withDefaults(values, { provider: "" }))
          .filter(([key, value]) => key !== "id" && key !== "enabled" && value !== undefined && value !== null)
          .map(([key, value]) => {
            if (key === "provider" && value === SELECT_DEFAULT_VALUE) return [key, ""];
            return [key, NUMBERS.has(key) && value !== "" ? Number(value) : value];
          })
      )
    );
    return { ...saved, provider: saved["provider"] || SELECT_DEFAULT_VALUE };
  }
}
