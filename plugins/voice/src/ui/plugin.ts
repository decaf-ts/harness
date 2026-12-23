/**
 * @module harness-voice/ui/plugin
 * @description The voice plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { DEFAULT_VOICE_SETTINGS, VoiceSettings } from "../shared/models/VoiceSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { VoiceMicPanel } from "./panels";

/** The microphone of the composer, and the settings section. */
export class VoicePlugin extends HarnessPlugin {
  readonly id = "voice";
  override readonly settings = VoiceSettings;
  override readonly panels = [VoiceMicPanel];
  override readonly texts = { en, pt };

  /**
   * The form gives text for every input: the seconds are converted here, and a blank one is left out. A cleared
   * select goes back to its default.
   */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const seconds = values["maxRecordingSeconds"];
    const blank = String(seconds ?? "").trim() === "";
    const { backend, language } = DEFAULT_VOICE_SETTINGS;
    const rest = this.withDefaults(values, { backend, language });
    if (blank) delete rest["maxRecordingSeconds"];
    else rest["maxRecordingSeconds"] = Number(seconds);
    return super.saveSettings(api, rest);
  }
}
