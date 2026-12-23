/**
 * @module harness-voice/ui/components/capture-test
 * @description The card that records a sample and shows its text.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal } from "@angular/core";
import {
  DcfButtonComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import { voiceBackendOptions, type VoiceEngineId } from "../../../shared/models/VoiceSettings";
import { VoiceCaptureError, type VoiceCaptureFailure } from "../../helpers/capture-error";
import { DictationRun, type DictationResult } from "../../helpers/dictation";
import { keepFocus } from "../../helpers/focus";
import { DcfHarnessVoiceDevicesService } from "../../services/devices.service";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";

/** Time between two reads of the level for the bar. */
const BAR_MS = 100;

/**
 * Records a sample with the chosen engine and shows the text here. It has no way to the composer of
 * the chat, and the text is kept nowhere.
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-capture-test",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfHarnessSettingsCardComponent, DcfProgressComponent, DcfTranslatePipe],
  templateUrl: "./capture-test.component.html",
  host: { class: "block w-full", "(document:keydown.escape)": "escape()" },
})
export class DcfHarnessVoiceCaptureTestComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  private readonly devices = inject(DcfHarnessVoiceDevicesService);
  protected readonly run = new DictationRun();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly starting = signal(false);
  protected readonly engine = signal<VoiceEngineId | "">("");
  protected readonly level = signal(0);
  protected readonly result = signal<DictationResult | null>(null);
  protected readonly failure = signal<{ kind: VoiceCaptureFailure; reason: string } | null>(null);
  protected readonly engineName = computed(
    () => voiceBackendOptions().find((option) => option.value === this.engine())?.text ?? ""
  );
  private meter?: ReturnType<typeof setInterval>;
  /** Goes up at each cancel, so what was asked before it says nothing. */
  private turn = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  protected async start(): Promise<void> {
    const values = this.store.values();
    if (!values || this.starting() || this.run.phase() !== "idle") return;
    const turn = ++this.turn;
    this.starting.set(true);
    this.failure.set(null);
    this.result.set(null);
    try {
      const { resolved } = await this.transport.status();
      if (turn !== this.turn) return;
      this.engine.set(resolved);
      await this.run.start({
        engine: resolved,
        settings: values,
        transcribe: (pcm, signal) => this.transport.transcribe(pcm, signal),
        onEnd: (failure) => (failure ? this.fail(failure) : void this.stop()),
      });
      if (resolved !== "browser") this.meter = setInterval(() => this.level.set(Math.min(100, Math.round(this.run.level() * 800))), BAR_MS);
      void this.devices.refresh();
    } catch (error: unknown) {
      if (turn === this.turn) this.fail(error);
    } finally {
      if (turn === this.turn) this.starting.set(false);
      keepFocus(this.host.nativeElement);
    }
  }

  protected async stop(): Promise<void> {
    if (this.run.phase() !== "recording") return;
    const turn = this.turn;
    this.stopBar();
    try {
      const result = await this.run.stop();
      if (turn === this.turn) this.result.set(result);
    } catch (error: unknown) {
      if (turn === this.turn) this.fail(error);
    }
    keepFocus(this.host.nativeElement);
  }

  protected escape(): void {
    if (this.starting() || this.run.phase() !== "idle") this.cancel();
  }

  private cancel(): void {
    this.turn += 1;
    this.stopBar();
    this.run.cancel();
    this.starting.set(false);
  }

  private fail(error: unknown): void {
    const kind = error instanceof VoiceCaptureError ? error.kind : "refused";
    this.cancel();
    if (kind !== "cancelled") this.failure.set({ kind, reason: reasonOf(error) });
  }

  private stopBar(): void {
    clearInterval(this.meter);
    this.level.set(0);
  }
}
