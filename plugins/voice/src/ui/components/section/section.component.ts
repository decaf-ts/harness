/**
 * @module harness-voice/ui/components/section
 * @description The cards of the voice section, in one column.
 */
import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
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
 * settings are read.
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-section",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
  /** What the chosen engine has. */
  protected readonly cards = computed(() => {
    const backend = this.store.values()?.backend;
    return backend ? VOICE_ENGINE_CARDS[backend] : undefined;
  });
}
