/**
 * @module harness-voice/ui/plugin
 * @description The voice plugin in the browser.
 */
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { VoiceMicPanel } from "./panels";

/** The microphone of the composer, and the settings section, which is a layout. */
@panel({ id: "voice.settings", pluginId: "voice", slot: "sidebar.settings", title: "voice.settings.title", order: 30 })
export class VoicePlugin extends HarnessPlugin {
  readonly id = "voice";
  override readonly settingsGroup = "basics";
  override readonly panels = [VoiceMicPanel];
  override readonly texts = { en, pt };
  override readonly shortcuts = [
    {
      id: "voice.dictate",
      title: "shortcuts.actions.voiceDictate",
      group: "shortcuts.groups.voice",
      fixed: [{ code: "F8", modifiers: [] }],
      keys: ["F8"],
    },
  ];
  override readonly layout = () => import("./layout/VoiceLayoutModel").then((m) => m.VoiceLayoutModel);
}
