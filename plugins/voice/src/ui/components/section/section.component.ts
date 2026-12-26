/**
 * @module harness-voice/ui/components/section
 * @description The cards of the voice section, in one column.
 */
import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsStateService } from "@decaf-ts/harness-core/ui";
import { VOICE_ENGINE_CARDS } from "../../../shared/models/VoiceSettings";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { DcfHarnessVoiceAccelerationComponent } from "../acceleration/acceleration.component";
import { DcfHarnessVoiceHealthComponent } from "../health/health.component";
import { DcfHarnessVoiceMicrophoneComponent } from "../microphone/microphone.component";
import { DcfHarnessVoiceModelsComponent } from "../models/models.component";
import { DcfHarnessVoiceRecognitionComponent } from "../recognition/recognition.component";
import { DcfHarnessVoiceShortcutComponent } from "../shortcut/shortcut.component";
import { voiceSectionTheme } from "../theme";

/**
 * Draws the cards in order, 24 px apart. A card the chosen engine does not have (`VOICE_ENGINE_CARDS`)
 * is destroyed; the others stay as they are when the engine changes. Nothing is drawn while the
 * settings are read. While the plugin of the page is off only the card that holds its switch row
 * is drawn: the routes of the other cards do not answer then.
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-section",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfHarnessSettingsCardComponent,
    DcfTranslatePipe,
    DcfHarnessVoiceAccelerationComponent,
    DcfHarnessVoiceHealthComponent,
    DcfHarnessVoiceMicrophoneComponent,
    DcfHarnessVoiceModelsComponent,
    DcfHarnessVoiceRecognitionComponent,
    DcfHarnessVoiceShortcutComponent,
  ],
  templateUrl: "./section.component.html",
  host: { "[class]": "theme.cards" },
})
export class DcfHarnessVoiceSectionComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  /** State of the plugin of the page; none where the section is drawn on its own. */
  private readonly page = inject(DcfHarnessSettingsStateService, { optional: true });
  /** Whether the plugin of the page is on: off, only the card of the switch row is drawn. */
  protected readonly on = computed(() => this.page?.on() ?? true);
  /** What the chosen engine has. */
  protected readonly cards = computed(() => {
    const backend = this.store.values()?.backend;
    return backend ? VOICE_ENGINE_CARDS[backend] : undefined;
  });
}
