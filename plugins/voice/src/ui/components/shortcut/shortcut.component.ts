/**
 * @module harness-voice/ui/components/shortcut
 * @description The card of the key that starts and ends a dictation.
 */
import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import { DcfButtonComponent, DcfInputFieldComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { DEFAULT_VOICE_SETTINGS } from "../../../shared/models/VoiceSettings";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { voiceSectionTheme } from "../theme";

const FUNCTION_KEY = /^F(?:[1-9]|1[0-9]|2[0-4])$/;
/** Keys that move the focus or only modify another: they pass. */
const PASSING = ["Tab", "Shift", "Control", "Alt", "Meta"];

/** Takes the next function key pressed in the field. */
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
    DcfTranslatePipe,
  ],
  templateUrl: "./shortcut.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceShortcutComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  protected readonly refused = signal(false);

  protected take(event: KeyboardEvent): void {
    if (PASSING.includes(event.key)) return;
    event.preventDefault();
    const taken = FUNCTION_KEY.test(event.key);
    this.refused.set(!taken);
    if (taken && event.key !== this.store.values()?.shortcut) void this.store.save({ shortcut: event.key });
  }

  protected restore(): void {
    this.refused.set(false);
    void this.store.save({ shortcut: DEFAULT_VOICE_SETTINGS.shortcut });
  }
}
