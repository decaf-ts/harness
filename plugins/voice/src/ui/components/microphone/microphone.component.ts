/**
 * @module harness-voice/ui/components/microphone
 * @description The card of the microphone of the browser.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import {
  DcfCheckboxComponent,
  DcfRangeComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { filter } from "rxjs";
import type { VoiceEngineId } from "../../../shared/models/VoiceSettings";
import { VoiceCaptureError, type VoiceCaptureFailure } from "../../helpers/capture-error";
import { textOf } from "../../helpers/format";
import { VoiceRecorder } from "../../helpers/recorder";
import { DcfHarnessVoiceDevicesService } from "../../services/devices.service";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";
import { voiceMicrophoneTheme } from "./theme";

type Filter = "echoCancellation" | "noiseSuppression" | "autoGainControl" | "normalize";

/** Value of the option of a microphone without a name: the row keeps names, so it saves the default. */
const UNNAMED = "unnamed:";
/** Time between two reads of the level. */
const METER_MS = 50;

/**
 * Input device with its level, volume and filters. While the card is looked at it keeps the chosen
 * microphone open without recording, which asks the permission and gives the names (DSH
 * `MicrophonePicker.tsx`). It is released when the card goes, the tab is hidden or another route is
 * shown (the application keeps a left page alive).
 */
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
  host: { class: "block w-full", "(document:visibilitychange)": "handleVisibility()" },
})
export class DcfHarnessVoiceMicrophoneComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  protected readonly meterTheme = voiceMicrophoneTheme;
  private readonly devices = inject(DcfHarnessVoiceDevicesService);
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);

  protected readonly bars = Array.from({ length: 8 }, (_, index) => index);
  /** How many bars are lit. */
  protected readonly level = signal(0);
  /** Why the microphone could not be opened. */
  protected readonly failure = signal<VoiceCaptureFailure | "">("");
  protected readonly visible = signal(!document.hidden);
  private readonly here = signal(true);
  private preview?: VoiceRecorder;
  private meter?: ReturnType<typeof setInterval>;

  private readonly device = computed(() => this.store.values()?.device);
  private readonly gain = computed(() => this.store.values()?.gain);
  /** What the engine of "Automatic" depends on. */
  private readonly engineInputs = computed(() => {
    const values = this.store.values();
    return values && [values.backend, values.endpoint, values.credential, values.whisperModel].join("|");
  });
  private readonly resolved = signal<VoiceEngineId | "">("");
  /** Whether the recognition of the browser would be used: it hears the default microphone by itself. */
  protected readonly browserEngine = computed(() => {
    const backend = this.store.values()?.backend;
    return backend === "browser" || (backend === "auto" && this.resolved() === "browser");
  });

  protected readonly filters: readonly { field: Filter; label: string }[] = [
    { field: "echoCancellation", label: "voice.microphone.echo" },
    { field: "noiseSuppression", label: "voice.microphone.noise" },
    { field: "autoGainControl", label: "voice.microphone.autoGain" },
    { field: "normalize", label: "voice.microphone.normalize" },
  ];

  /**
   * The system default, the microphones by name and the saved one, marked unavailable, when it is
   * not among them.
   */
  protected readonly options = computed(() => {
    this.language();
    const { names, unnamed } = this.devices.list();
    const saved = this.store.values()?.device ?? "";
    const system = this.translate.instant("voice.microphone.system");
    const missing = this.translate.instant("voice.microphone.missing");
    return [
      { value: "", text: names.length || unnamed.length ? system : `${system} — ${missing}` },
      ...names.map((name) => ({ value: name, text: name })),
      ...unnamed.map((id) => ({ value: UNNAMED + id, text: this.translate.instant("voice.microphone.unnamed") })),
      ...(saved && !names.includes(saved) ? [{ value: saved, text: `${saved} — ${missing}` }] : []),
    ];
  });
  protected readonly volume = computed(() => Math.round((this.store.values()?.gain ?? 1) * 100));
  protected readonly volumeLabel = computed(() => {
    this.language();
    return this.translate.instant("voice.microphone.volume", { percent: this.volume() });
  });

  constructor() {
    inject(DestroyRef).onDestroy(this.devices.watch());
    const router = inject(Router);
    const path = (): string => router.url.split(/[?#]/)[0];
    const home = path();
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        const here = path() === home;
        // Released here and not only by the effect: a page left behind runs no effect.
        if (!here) this.release();
        this.here.set(here);
      });
    // Only another microphone, or looking again, opens it: never another field of the row.
    effect((onCleanup) => {
      this.device();
      if (!this.here() || !this.visible()) return;
      untracked(() => void this.open());
      onCleanup(() => this.release());
    });
    effect(() => {
      const gain = this.gain();
      if (gain !== undefined) this.preview?.setGain(gain);
    });
    effect(() => {
      this.engineInputs();
      this.store.installs();
      untracked(() => void this.describe());
    });
  }

  protected chooseDevice(event: unknown): void {
    const value = textOf(event);
    const device = value.startsWith(UNNAMED) ? "" : value;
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

  protected handleVisibility(): void {
    // Released here and not only by the effect: a page left behind runs no effect.
    if (document.hidden) this.release();
    this.visible.set(!document.hidden);
  }

  /** Opens the chosen microphone for its level, then lists again: the names come with the permission. */
  private async open(): Promise<void> {
    const values = this.store.values();
    if (!values) return;
    const preview = new VoiceRecorder();
    this.preview = preview;
    try {
      await preview.preview(values, () => preview.release());
      if (this.preview !== preview) return preview.release();
      preview.setGain(this.store.values()?.gain ?? values.gain);
      // The 32-bit samples read 0.05 as a hair over it, which would light one bar more.
      this.meter = setInterval(() => this.level.set(Math.min(8, Math.ceil(preview.level() * 40 - 1e-5))), METER_MS);
      this.failure.set("");
      await this.devices.refresh();
    } catch (error: unknown) {
      // Released meanwhile: there is nothing to say.
      if (this.preview !== preview) return;
      this.failure.set(error instanceof VoiceCaptureError ? error.kind : "missing");
    }
  }

  private release(): void {
    clearInterval(this.meter);
    this.preview?.release();
    this.preview = undefined;
    this.level.set(0);
  }

  /** Asks the server which engine "Automatic" would use. */
  private async describe(): Promise<void> {
    if (this.store.values()?.backend !== "auto") return;
    try {
      await this.store.settled();
      this.resolved.set((await this.transport.status()).resolved);
    } catch {
      // Without an answer the note is not shown; the recognition card says what failed.
    }
  }
}
