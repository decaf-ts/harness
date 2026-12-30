/**
 * @module harness-voice/ui/plugin
 * @description The voice plugin in the browser.
 */
import { DestroyRef, effect, inject, untracked } from "@angular/core";
import { HARNESS_SHORTCUTS } from "@decaf-ts/harness-core/ui/common";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { DEFAULT_VOICE_SETTINGS } from "../shared/models/VoiceSettings";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { VoiceMicPanel } from "./panels";
import { DcfHarnessVoiceSettingsService } from "./services/settings.service";

/** The microphone of the composer, and the settings section, which is a layout. */
@panel({ id: "voice.settings", pluginId: "voice", slot: "sidebar.settings", title: "voice.settings.title", order: 30 })
export class VoicePlugin extends HarnessPlugin {
  readonly id = "voice";
  override readonly settingsGroup = "basics";
  override readonly panels = [VoiceMicPanel];
  override readonly texts = { en, pt };
  override readonly layout = () => import("./layout/VoiceLayoutModel").then((m) => m.VoiceLayoutModel);

  /** Reads the settings: the shortcut of the page follows the key of the voice setting. */
  override start(): void {
    void inject(DcfHarnessVoiceSettingsService).load();
  }

  /** The dictation row follows the key of the voice setting: the setting is the only owner. */
  override page(): void {
    const shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
    if (!shortcuts) return;
    const settings = inject(DcfHarnessVoiceSettingsService);
    const destroyRef = inject(DestroyRef);
    let current = "";
    let dispose: (() => void) | undefined;
    const register = (key: string): void => {
      if (key === current) return;
      dispose?.();
      current = key;
      dispose = shortcuts.register({
        id: "voice.dictate",
        title: "shortcuts.actions.voiceDictate",
        group: "shortcuts.groups.voice",
        fixed: [{ code: key, modifiers: [] }],
        keys: [key],
      });
    };
    register(DEFAULT_VOICE_SETTINGS.shortcut);
    effect(() => {
      const key = settings.values()?.shortcut ?? DEFAULT_VOICE_SETTINGS.shortcut;
      untracked(() => register(key));
    });
    destroyRef.onDestroy(() => dispose?.());
  }
}
