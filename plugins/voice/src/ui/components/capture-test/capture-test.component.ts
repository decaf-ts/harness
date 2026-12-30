/**
 * @module harness-voice/ui/components/capture-test
 * @description The row that records a sample and shows its text.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { TranslateService } from "@ngx-translate/core";
import { voiceBackendOptions, type VoiceEngineId } from "../../../shared/models/VoiceSettings";
import { VoiceCaptureError, type VoiceCaptureFailure } from "../../helpers/capture-error";
import { DictationRun, type DictationResult } from "../../helpers/dictation";
import { isDesktopApp } from "../../helpers/desktop";
import { keepFocus } from "../../helpers/focus";
import { engineFailure } from "../../helpers/format";
import { DcfHarnessVoiceDevicesService } from "../../services/devices.service";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_SETTINGS_TRANSPORT } from "../../transport/voice.client";
import { voiceSectionTheme } from "../theme";
import { voiceCaptureTestTheme } from "./theme";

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
  imports: [DcfButtonComponent, DcfHarnessSettingsItemComponent, DcfProgressComponent, DcfTranslatePipe],
  templateUrl: "./capture-test.component.html",
  host: { class: "block w-full", "(document:keydown.escape)": "escape()" },
})
export class DcfHarnessVoiceCaptureTestComponent {
  protected readonly store = inject(DcfHarnessVoiceSettingsService);
  protected readonly theme = voiceSectionTheme;
  protected readonly rowTheme = voiceCaptureTestTheme;
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  private readonly devices = inject(DcfHarnessVoiceDevicesService);
  private readonly translate = inject(TranslateService);
  protected readonly run = new DictationRun();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly starting = signal(false);
  /** The engine of the last test of this choice. */
  private readonly used = signal<VoiceEngineId | "">("");
  /** The engine the row names: the one of the last test, else the one that would be used. */
  protected readonly engine = computed(() => this.used() || this.store.engine());
  protected readonly level = signal(0);
  protected readonly result = signal<DictationResult | null>(null);
  /** `unsaved`: a refused choice; `failed`: a local engine failed, `reason` being the whole sentence. */
  protected readonly failure = signal<{ kind: VoiceCaptureFailure | "unsaved" | "failed"; reason: string } | null>(null);
  protected readonly engineName = computed(
    () => voiceBackendOptions().find((option) => option.value === this.engine())?.text ?? ""
  );
  private meter?: ReturnType<typeof setInterval>;
  /** Goes up at each cancel, so what was asked before it says nothing. */
  private turn = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
    const chosen = computed(() => this.store.values()?.backend);
    // Another engine was chosen: what was recorded or said by the one before goes away.
    effect(() => {
      chosen();
      untracked(() => {
        this.cancel();
        this.used.set("");
        this.result.set(null);
        this.failure.set(null);
      });
    });
    // The server resolved another engine: the one of the last test is no longer the one to name.
    effect(() => {
      this.store.engine();
      untracked(() => {
        if (this.run.phase() === "idle" && !this.starting()) this.used.set("");
      });
    });
  }

  protected async start(): Promise<void> {
    if (!this.store.values() || this.starting() || this.run.phase() !== "idle") return;
    const turn = ++this.turn;
    this.starting.set(true);
    this.failure.set(null);
    this.result.set(null);
    try {
      // The server answers about what is saved: a choice just made goes first.
      await this.store.settled();
      if (turn !== this.turn) return;
      const [refused] = Object.values(this.store.errors());
      const values = this.store.values();
      if (refused !== undefined || !values) return this.failure.set({ kind: "unsaved", reason: refused ?? "" });
      const { resolved } = await this.transport.status();
      if (turn !== this.turn) return;
      this.used.set(resolved);
      if (resolved === "browser" && isDesktopApp()) {
        this.fail(new VoiceCaptureError("noRecognition", this.translate.instant("voice.engine.noBrowser") as string));
        return;
      }
      await this.run.start({
        engine: resolved,
        locale: this.translate.currentLang,
        settings: values,
        transcribe: (samples, signal) => this.transport.transcribe(samples, signal),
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
      if (turn === this.turn) {
        this.result.set(result);
        // The server may have answered with another engine than the one asked about.
        this.used.set(result.engine as VoiceEngineId);
      }
    } catch (error: unknown) {
      if (turn === this.turn) this.fail(error);
    }
    keepFocus(this.host.nativeElement);
  }

  protected escape(): void {
    if (!this.starting() && this.run.phase() === "idle") return;
    this.cancel();
    keepFocus(this.host.nativeElement);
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
    const said = engineFailure(reasonOf(error), (key, params) => this.translate.instant(key, params));
    // A refusal of the server may name why an engine is not usable by its translation key.
    const reason = said ?? reasonOf(error).replace(/voice\.engine\.\w+/g, (key) => this.translate.instant(key, { language: this.store.languageName() }));
    if (kind !== "cancelled") this.failure.set({ kind: said ? "failed" : kind, reason });
    // An engine that failed is left out from now on: the reason shows without another change.
    if (kind === "refused") void this.store.askEngine();
  }

  private stopBar(): void {
    clearInterval(this.meter);
    this.level.set(0);
  }
}
