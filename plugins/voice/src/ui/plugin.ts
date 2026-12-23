/**
 * @module harness-voice/ui/plugin
 * @description The voice plugin in the browser.
 */
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "@decaf-ts/harness-core/ui/shell";
import { VoiceSettings } from "../shared/models/VoiceSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { VoiceMicPanel } from "./panels";

/** The microphone of the composer, and the settings section. */
export class VoicePlugin extends HarnessPlugin {
  readonly id = "voice";
  override readonly settings = VoiceSettings;
  override readonly panels = [VoiceMicPanel];
  override readonly texts = { en, pt };

  /** The form gives text for every input: the seconds are converted here, and a blank one is left out. */
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings): Promise<HarnessPluginSettings> {
    const seconds = values["maxRecordingSeconds"];
    const blank = seconds === undefined || String(seconds).trim() === "";
    const rest: HarnessPluginSettings = { ...values };
    if (blank) delete rest["maxRecordingSeconds"];
    else rest["maxRecordingSeconds"] = Number(seconds);
    return super.saveSettings(api, rest);
  }
}
