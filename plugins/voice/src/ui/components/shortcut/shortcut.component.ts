/**
 * @module harness-voice/ui/components/shortcut
 * @description The card of the key that starts and ends a dictation.
 */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import {
  DEFAULT_VOICE_SETTINGS,
  voiceShortcutModeOptions,
  type VoiceShortcutMode,
} from "../../../shared/models/VoiceSettings";
import { textOf } from "../../helpers/format";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { voiceSectionTheme } from "../theme";

const FUNCTION_KEY = /^F(?:[1-9]|1[0-9]|2[0-4])$/;
/** Keys that move the focus or only modify another: they pass. */
const PASSING = ["Tab", "Shift", "Control", "Alt", "Meta"];

/** Takes the next function key pressed in the field, and the way of that key. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-shortcut",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./shortcut.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceShortcutComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  protected readonly refused = signal(false);
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);
  protected readonly modes = computed(() => {
    this.language();
    return voiceShortcutModeOptions().map(({ value, text }) => ({ value, text: this.translate.instant(text) }));
  });

  protected take(event: KeyboardEvent): void {
    if (PASSING.includes(event.key)) return;
    event.preventDefault();
    const taken = FUNCTION_KEY.test(event.key);
    this.refused.set(!taken);
    if (taken && event.key !== this.store.values()?.shortcut) void this.store.save({ shortcut: event.key });
  }

  protected chooseMode(event: unknown): void {
    const shortcutMode = textOf(event) as VoiceShortcutMode;
    if (shortcutMode && shortcutMode !== this.store.values()?.shortcutMode) void this.store.save({ shortcutMode });
  }

  protected restore(): void {
    this.refused.set(false);
    const { shortcut, shortcutMode } = DEFAULT_VOICE_SETTINGS;
    void this.store.save({ shortcut, shortcutMode });
  }
}
