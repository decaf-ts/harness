/**
 * @module harness-voice/ui/components/recognition
 * @description The card of the recognition: engine, remote server, the test and limits of a recording.
 */
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import {
  DEFAULT_VOICE_SETTINGS,
  voiceBackendOptions,
  voiceLanguageOptions,
} from "../../../shared/models/VoiceSettings";
import { isDesktopApp } from "../../helpers/desktop";
import { textOf } from "../../helpers/format";
import { DcfHarnessVoiceSettingsService, type VoiceSettingsValues } from "../../services/settings.service";
import { DcfHarnessVoiceCaptureTestComponent } from "../capture-test/capture-test.component";
import { DcfHarnessVoiceEngineBadgesComponent } from "../engine-badges/engine-badges.component";
import { voiceSectionTheme } from "../theme";

/** The fields "Restaurar padrões" of this card writes. */
const FIELDS = [
  "backend",
  "endpoint",
  "credential",
  "model",
  "language",
  "keywords",
  "silenceSeconds",
  "noiseGate",
] as const;

type TextField = "endpoint" | "credential" | "model" | "keywords";
type NumberField = "silenceSeconds" | "noiseGate";

/** Engine, language, the test of the capture, remote server and the limits of a recording. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-recognition",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessVoiceCaptureTestComponent,
    DcfHarnessVoiceEngineBadgesComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./recognition.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceRecognitionComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  /** The engines of the select: the browser one is hidden in the desktop app. */
  protected readonly engines = voiceBackendOptions({ desktop: isDesktopApp() });
  protected readonly desktop = isDesktopApp();
  protected readonly languages = voiceLanguageOptions();
  protected readonly remote: readonly { field: TextField; label: string; help?: string }[] = [
    { field: "endpoint", label: "voice.settings.endpoint", help: "voice.settings.endpointHelp" },
    { field: "credential", label: "voice.settings.credential", help: "voice.settings.credentialHelp" },
    { field: "model", label: "voice.settings.model" },
  ];
  protected readonly limits: readonly { field: NumberField; label: string; help: string; step: number }[] = [
    { field: "silenceSeconds", label: "voice.settings.silenceSeconds", help: "voice.settings.silenceSecondsHelp", step: 0.5 },
    { field: "noiseGate", label: "voice.settings.noiseGate", help: "voice.settings.noiseGateHelp", step: 0.005 },
  ];

  protected choose(field: "backend" | "language", event: unknown): void {
    const value = textOf(event);
    if (value && value !== this.store.values()?.[field]) void this.store.save({ [field]: value });
  }

  protected write(field: TextField, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (value !== this.store.values()?.[field]) void this.store.save({ [field]: value });
  }

  /** An emptied number is not sent, and the saved one comes back. */
  protected count(field: NumberField, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.value.trim() === "") {
      if (this.store.errors()[field]) this.store.revert(field);
      // After the library field has written its own emptied value.
      queueMicrotask(() => (input.value = String(this.store.values()?.[field])));
    } else if (Number(input.value) !== this.store.values()?.[field]) void this.store.save({ [field]: Number(input.value) });
  }

  protected restore(): void {
    void this.store.save(
      Object.fromEntries(FIELDS.map((field) => [field, DEFAULT_VOICE_SETTINGS[field]])) as Partial<VoiceSettingsValues>
    );
  }
}
