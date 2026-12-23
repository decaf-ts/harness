/**
 * @module harness-voice/ui/components/mic-button
 * @description The working microphone button of the composer, registered by the voice plugin.
 * @summary Wraps the always-disabled mic button of the chat: it polls the dictation status,
 * starts on a click or on the configured key, stops on the next press (or when the key is let
 * go after a hold), cancels on Escape and puts the transcript in the composer at the caret
 * through {@link DcfHarnessComposerInsertService}. It never sends the message. A component
 * delivers a limit-end text by itself only for the recording its own start answered; a
 * recording of another tab shows as busy and receives nothing from here. The tooltip
 * names the phase and carries the failure reason. The key listener is owned here, so it dies
 * with the plugin: no conversation on the screen means no listener.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import { NgxMediaService, Dynamic, AngularEngineKeys } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import { DcfHarnessChatMicButtonComponent } from "@decaf-ts/harness-chat/ui";
import { DcfHarnessComposerInsertService } from "@harness/ui";
import type { VoicePhase, VoiceStatusView } from "../../../shared/models/VoiceSettings";
import { VOICE_TRANSPORT, VoiceClient, type VoiceTransport } from "../../transport/voice.client";
import { voiceMicButtonTheme } from "./theme";
import type { IVoiceMicButtonTheme } from "./theme";

/** A key held down past this many milliseconds counts as push-to-talk: the release ends it. */
const HOLD_MS = 500;
/** Interval of the status poll, in milliseconds. */
const POLL_MS = 1000;

/**
 * Whether a surface that owns Escape is open: a dialog, a menu, a listbox, an Ionic modal or
 * popover, or an open native dialog. The mic button leaves the key to them.
 * @returns {boolean} `true` when one is in the document.
 * @function overlayOpen
 */
function overlayOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"],[role="menu"],[role="listbox"],ion-modal,ion-popover,dialog[open]'
    ) !== null
  );
}

/** Microphone button of the chat composer, wired to the voice plugin of the server. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-mic-button",
  standalone: true,
  imports: [CommonModule, DcfHarnessChatMicButtonComponent],
  templateUrl: "./mic-button.component.html",
  styleUrl: "./mic-button.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessVoiceMicButtonComponent implements IDecafComponent {
  /** Harness API base URL, forwarded by the composer microphone seat. */
  readonly apiBaseUrl = input("");
  /** Bearer token, forwarded by the seat when configured. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Session of the conversation the button belongs to; accepted for the seat contract, unused today. */
  readonly sessionId = input<string | undefined>(undefined);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  readonly uid = input(`dcf-voice-mic-button`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  readonly theme = input<Partial<IVoiceMicButtonTheme>>();
  /**
   * Emitted once a stop answered, with the transcript text, possibly empty; only a non-empty
   * text is inserted into the composer. For tests and for a host that wants to know.
   */
  readonly transcriptEvent = output<string>();

  protected readonly resolvedTheme = computed<IVoiceMicButtonTheme>(() => ({
    ...voiceMicButtonTheme,
    ...this.theme(),
  }));
  /** Latest status of the dictation service, or `null` before the first poll answers. */
  protected readonly status = signal<VoiceStatusView | null>(null);
  /** Text of the last failed action, shown by the tooltip. */
  protected readonly failure = signal<string | null>(null);
  /** Whether a key press is held down, for push-to-talk. */
  private keyDownAt = 0;
  /**
   * Id of the recording this component started, as its successful start answered it; a
   * refused start claims nothing, and a component that only sees another tab's recording by
   * the poll stays out of it.
   */
  private ownership: string | null = null;
  /** While this component's own start is in flight, its preparing phase is its own. */
  private starting = false;
  /** The automatic delivery of a limit-end text, so one limit end is asked once. */
  private delivering = false;
  private readonly insert = inject(DcfHarnessComposerInsertService);
  private readonly translate = inject(TranslateService);
  private readonly mediaService = inject(NgxMediaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  /** Transport provided by a host or a test; when absent, the seat inputs build the client. */
  private readonly injectedTransport = inject(VOICE_TRANSPORT, { optional: true });
  /** Default client, rebuilt when the harness address changes. */
  private client?: VoiceClient;
  private clientKey = "";
  private pollTimer?: ReturnType<typeof setInterval>;

  /**
   * The transport of this button: the provided one, or the client of the seat inputs.
   * @returns {VoiceTransport} the transport to ask.
   */
  private transport(): VoiceTransport {
    if (this.injectedTransport) return this.injectedTransport;
    const key = `${this.apiBaseUrl()}|${this.apiToken() ?? ""}`;
    if (!this.client || this.clientKey !== key) {
      this.client = new VoiceClient({ baseUrl: this.apiBaseUrl(), token: this.apiToken() });
      this.clientKey = key;
    }
    return this.client;
  }

  protected readonly phase = computed<VoicePhase>(() => this.status()?.phase ?? "idle");

  /**
   * Whether the recording in the status belongs to this component: it started it (its
   * successful start answered the id), or its own start is still in flight.
   * @returns {boolean} `true` when the component owns the recording.
   */
  private mine(): boolean {
    const status = this.status();
    if (!status) return false;
    if (this.ownership !== null && status.recordingId === this.ownership) return true;
    return this.starting && status.phase === "preparing";
  }

  /**
   * The chat button swallows clicks while disabled, so it is disabled only when nothing can
   * be done here: dictation off, engine unavailable, a phase that ignores clicks, or a
   * recording another tab started — this component sends nothing for it. The recording this
   * component owns is never disabled: its click stops it.
   */
  protected readonly disabled = computed(() => {
    const status = this.status();
    if (!status) return true;
    if (!status.enabled || !status.engineAvailable) return true;
    const phase = this.phase();
    if (phase === "recording") return !this.mine();
    return phase === "preparing" || phase === "transcribing";
  });
  protected readonly recording = computed(() => this.phase() === "recording");

  /** Accessible name and tooltip: the phase, or the failure reason. */
  protected readonly label = computed(() => {
    const reason = this.failure();
    if (reason) {
      const prefix = this.translate.instant("voice.mic.error");
      return `${prefix}: ${reason}`;
    }
    const key: Record<VoicePhase | "off", string> = {
      idle: "voice.mic.idle",
      preparing: "voice.mic.preparing",
      recording: "voice.mic.recording",
      transcribing: "voice.mic.transcribing",
      off: "voice.mic.off",
    };
    const status = this.status();
    if (!status) return this.translate.instant("voice.mic.idle");
    if (!status.enabled) return this.translate.instant("voice.mic.off");
    if (!status.engineAvailable) {
      return `${this.translate.instant("voice.mic.off")}: ${status.detail ?? ""}`.trim();
    }
    // A recording of another tab is busy here: this component stays out of it.
    if (this.phase() === "recording" && !this.mine()) {
      return this.translate.instant("voice.mic.busy");
    }
    return this.translate.instant(key[this.phase()]);
  });

  /** Theme override of the chat button: the live states pulse or colour the icon. */
  protected readonly buttonTheme = computed(() => {
    const phase = this.phase();
    if (phase === "recording") return { enabled: this.resolvedTheme().recording };
    if (phase === "transcribing") return { enabled: this.resolvedTheme().transcribing };
    return {};
  });

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark)
      );
    });
    effect(() => {
      // Reading the inputs keeps the default client aligned with the seat; a change re-polls.
      void this.apiBaseUrl();
      void this.apiToken();
      untracked(() => void this.refresh());
    });
    // One poll per second keeps the phase honest; local server, local cost.
    this.pollTimer = setInterval(() => void this.refresh(), POLL_MS);
    this.destroyRef.onDestroy(() => {
      if (this.pollTimer !== undefined) clearInterval(this.pollTimer);
      document.removeEventListener("keydown", this.handleKeydown, true);
      document.removeEventListener("keyup", this.handleKeyup, true);
      window.removeEventListener("blur", this.handleBlur);
    });
    document.addEventListener("keydown", this.handleKeydown, true);
    document.addEventListener("keyup", this.handleKeyup, true);
    window.addEventListener("blur", this.handleBlur);
  }

  /** Starts or stops the recording, following the phase; a pending limit text is delivered. */
  protected async handleToggle(): Promise<void> {
    const phase = this.phase();
    if (phase === "idle") {
      if (this.status()?.hasPendingText) await this.deliverPending();
      else await this.start();
    } else if (phase === "recording" && this.mine()) await this.stop();
  }

  /**
   * Asks the server to start the recording. Only a successful answer claims the recording:
   * its id becomes the ownership of this component.
   * @returns {Promise<void>} resolves once the start was asked.
   */
  private async start(): Promise<void> {
    if (this.phase() !== "idle") return;
    this.failure.set(null);
    this.starting = true;
    try {
      const status = await this.transport().start();
      this.ownership = status.recordingId ?? null;
      this.status.set(status);
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.starting = false;
    }
  }

  /** Asks the server to stop and puts the transcript in the composer at the caret. */
  private async stop(): Promise<void> {
    if (this.phase() !== "recording") return;
    this.failure.set(null);
    try {
      const text = (await this.transport().stop(this.ownership ?? undefined)).trim();
      this.ownership = null;
      this.transcriptEvent.emit(text);
      if (text) this.insert.insert(text);
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      void this.refresh();
    }
  }

  /** Cancels the recording, also while it is still starting; no-op when idle. */
  private async cancel(): Promise<void> {
    if (this.phase() === "idle") return;
    this.failure.set(null);
    try {
      await this.transport().cancel();
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      void this.refresh();
    }
  }

  private async refresh(): Promise<void> {
    try {
      const status = await this.transport().status();
      if (status.recordingId === null) this.ownership = null;
      this.status.set(status);
      // A recording this component owns ended by the cap: its text is asked now, once. A
      // pending text of another tab waits for a press here.
      if (
        status.phase === "idle" &&
        status.hasPendingText &&
        this.ownership !== null &&
        status.recordingId === this.ownership
      ) {
        void this.deliverPending();
      }
    } catch {
      // A server that does not answer keeps the last status; the tooltip shows the phase.
    }
  }

  /**
   * Asks the stop that delivers the text of a recording ended by the cap and puts it at the
   * caret. A press in the same state asks for the same delivery.
   * @returns {Promise<void>} resolves once the delivery was asked.
   */
  private async deliverPending(): Promise<void> {
    if (this.delivering) return;
    this.delivering = true;
    this.failure.set(null);
    try {
      const text = (await this.transport().stop(this.ownership ?? undefined)).trim();
      this.ownership = null;
      this.transcriptEvent.emit(text);
      if (text) this.insert.insert(text);
    } catch (error: unknown) {
      this.fail(error);
    } finally {
      this.delivering = false;
      void this.refresh();
    }
  }

  private fail(error: unknown): void {
    this.failure.set(
      error instanceof HarnessError || error instanceof Error
        ? error.message
        : String(error)
    );
    void this.refresh();
  }

  /**
   * The key of the settings starts and ends a recording: a short press toggles, a key held
   * down records until it is let go. Events from the button itself are left to the click.
   * @param {KeyboardEvent} event - the document keydown, captured.
   * @returns {void}
   */
  private readonly handleKeydown = (event: KeyboardEvent): void => {
    const status = this.status();
    if (!status || this.host.nativeElement.contains(event.target as Node)) return;
    if (event.key === "Escape") {
      // A dialog, a menu or a popup of the application owns Escape; when nothing is ours to
      // cancel, the event goes on untouched.
      if (overlayOpen() || this.phase() === "idle") return;
      if (!this.mine()) return;
      event.preventDefault();
      void this.cancel();
      return;
    }
    if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
    if (event.code !== status.shortcut || event.repeat || !status.enabled) return;
    event.preventDefault();
    if (this.phase() === "idle") {
      if (status.hasPendingText) {
        void this.deliverPending();
        return;
      }
      this.keyDownAt = Date.now();
      void this.start();
      return;
    }
    // A recording of another tab is left alone: this component sends nothing for it.
    if (this.phase() === "recording" && this.mine()) void this.stop();
  };

  /**
   * A key held down for a moment records until it is let go; a quick release keeps the
   * recording, so the next press ends it. A release past the hold threshold while the start
   * is still preparing cancels it: no recording begins with no key held.
   * @param {KeyboardEvent} event - the document keyup, captured.
   * @returns {void}
   */
  private readonly handleKeyup = (event: KeyboardEvent): void => {
    const status = this.status();
    if (!status || !this.keyDownAt || event.code !== status.shortcut) return;
    const heldMs = Date.now() - this.keyDownAt;
    this.keyDownAt = 0;
    if (heldMs < HOLD_MS) return;
    const phase = this.phase();
    if (phase === "recording" && this.mine()) void this.stop();
    else if (phase === "preparing" && this.mine()) void this.cancel();
  };

  /**
   * The window lost the focus: the key is gone. A hold released this way cancels a start
   * that is still preparing, and only clears the hold of a live recording.
   * @returns {void}
   */
  private readonly handleBlur = (): void => {
    if (!this.keyDownAt) return;
    const heldMs = Date.now() - this.keyDownAt;
    this.keyDownAt = 0;
    if (heldMs >= HOLD_MS && this.phase() === "preparing" && this.mine()) void this.cancel();
  };
}
