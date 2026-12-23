/**
 * @module harness-voice/ui/components/microphone
 * @description The card of the microphone of the browser.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import {
  DcfCheckboxComponent,
  DcfRangeComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { textOf } from "../../helpers/format";
import { DcfHarnessVoiceDevicesService } from "../../services/devices.service";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { voiceSectionTheme } from "../theme";

type Filter = "echoCancellation" | "noiseSuppression" | "autoGainControl" | "normalize";

/** Input device, volume and filters. It never opens the microphone. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-microphone",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfCheckboxComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfRangeComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./microphone.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessVoiceMicrophoneComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  private readonly devices = inject(DcfHarnessVoiceDevicesService);
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);

  protected readonly filters: readonly { field: Filter; label: string }[] = [
    { field: "echoCancellation", label: "voice.microphone.echo" },
    { field: "noiseSuppression", label: "voice.microphone.noise" },
    { field: "autoGainControl", label: "voice.microphone.autoGain" },
    { field: "normalize", label: "voice.microphone.normalize" },
  ];

  /**
   * The system default, the microphones with a name and the saved one when it is not among them.
   * Without a permission the browser gives no name, so a saved one cannot be called missing.
   */
  protected readonly options = computed(() => {
    this.language();
    const { names, unnamed } = this.devices.list();
    const saved = this.store.values()?.device ?? "";
    const missing = saved && !names.includes(saved);
    return [
      { value: "", text: this.translate.instant("voice.microphone.system") },
      ...names.map((name) => ({ value: name, text: name })),
      ...(missing
        ? [{ value: saved, text: unnamed ? saved : `${saved} — ${this.translate.instant("voice.microphone.missing")}` }]
        : []),
    ];
  });
  protected readonly unnamed = computed(() => this.devices.list().unnamed);
  protected readonly volume = computed(() => Math.round((this.store.values()?.gain ?? 1) * 100));
  protected readonly volumeLabel = computed(() => {
    this.language();
    return this.translate.instant("voice.microphone.volume", { percent: this.volume() });
  });

  constructor() {
    inject(DestroyRef).onDestroy(this.devices.watch());
  }

  protected chooseDevice(event: unknown): void {
    const device = textOf(event);
    if (device !== this.store.values()?.device) void this.store.save({ device });
  }

  protected setVolume(event: unknown): void {
    const percent = Number(textOf(event));
    if (percent && percent !== this.volume()) void this.store.save({ gain: percent / 100 });
  }

  protected toggle(field: Filter, event: unknown): void {
    const on = textOf(event) === "true";
    if (on !== this.store.values()?.[field]) void this.store.save({ [field]: on });
  }
}
