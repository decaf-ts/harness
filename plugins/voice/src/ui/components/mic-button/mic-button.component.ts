/**
 * @module harness-voice/ui/components/mic-button
 * @description The working microphone button of the composer, registered by the voice plugin.
 * @summary A press (or the configured key) records the microphone of the browser with
 * {@link DictationRun}; while it records the capture row takes the composer, through
 * {@link workspaceComposerMicExpanded}. The next press, a press on the row, silence or 600
 * seconds end it; with the shortcut in `hold`, so does letting the key go. Escape, leaving the
 * window, hiding the tab and opening another conversation cancel a recording, never an opening or a
 * transcription (DSH `MicButton.tsx`). Going to another page cancels an opening or a recording: the router
 * keeps the page behind out of change detection, and its microphone would stay open unseen.
 * Before inserting the text it is resolved as a deterministic control phrase through
 * {@link resolveVoiceControl}: a matched operation executes on the voice channel under control
 * policy and approval and its result, approval need or refusal is announced instead of being
 * inserted; an unresolved or empty transcript keeps the dictation behavior. The text goes where
 * the caret was when the recording began, through {@link DcfHarnessComposerInsertService}; with
 * another conversation opened during the transcription it is kept and offered as "insert here".
 * It never sends the message.
 * The status of the server is asked when the button is drawn, before each recording, after a
 * failure and after a change of the settings or of the language of the application. The key listener is owned here, so it dies with the plugin.
 */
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
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  getNgxToast,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessChatMicButtonComponent } from "@decaf-ts/harness-chat/ui";
import { DcfHarnessComposerInsertService, workspaceComposerMicExpanded } from "@decaf-ts/harness-core/ui/common";
import type { ComposerInsertionPoint } from "@decaf-ts/harness-core/ui/common";
import type { VoiceStatusView } from "../../../shared/models/VoiceSettings";
import { VoiceCaptureError } from "../../helpers/capture-error";
import { DictationRun } from "../../helpers/dictation";
import { resolveVoiceControl, type VoiceControlOutcome } from "../../helpers/voice-control";
import { keepFocus } from "../../helpers/focus";
import { engineFailure, languageName } from "../../helpers/format";
import { DcfHarnessVoiceSettingsService, reasonOf } from "../../services/settings.service";
import { VOICE_TRANSPORT, VoiceClient, type VoiceTransport } from "../../transport/voice.client";
import { DcfHarnessVoiceCaptureBarComponent } from "../capture-bar/capture-bar.component";
import { voiceMicButtonTheme } from "./theme";
import type { IVoiceMicButtonTheme } from "./theme";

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

/** The page of an address: what a change of conversation on it does not move. */
const pathOf = (url: string): string => url.split(/[?#]/)[0];

/**
 * Microphone button of the chat composer, wired to the voice plugin of the server.
 * @class DcfHarnessVoiceMicButtonComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-mic-button",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessChatMicButtonComponent,
    DcfHarnessVoiceCaptureBarComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./mic-button.component.html",
  styleUrl: "./mic-button.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "[class.flex-1]": "recording()", "[class.min-w-0]": "recording()" },
})
export class DcfHarnessVoiceMicButtonComponent implements IDecafComponent {
  /** Harness API base URL, forwarded by the composer microphone seat. */
  readonly apiBaseUrl = input("");
  /** Bearer token, forwarded by the seat when configured. */
  readonly apiToken = input<string | undefined>(undefined);
  /** Session of the conversation the button belongs to; accepted for the seat contract, unused. */
  readonly sessionId = input<string | undefined>(undefined);
  /** Whether the chat of the button has the focus; the key starts a dictation only then. */
  readonly focused = input(true);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  readonly uid = input(`dcf-voice-mic-button-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);
  readonly theme = input<Partial<IVoiceMicButtonTheme>>();
  /** Emitted with the text of each recording, possibly empty. */
  readonly transcriptEvent = output<string>();

  protected readonly resolvedTheme = computed<IVoiceMicButtonTheme>(() => ({
    ...voiceMicButtonTheme,
    ...this.theme(),
  }));
  private readonly status = signal<VoiceStatusView | null>(null);
  /** Language of the settings, read when a reason has to name it. */
  private readonly spoken = signal("auto");
  /** Text of the last failure; `whole` already says that the browser takes over. */
  private readonly notice = signal<{ text: string; whole?: boolean }>({ text: "" });
  /** Text of the last deterministic control result or refusal. */
  protected readonly controlNotice = signal("");
  /** A text whose conversation was not the open one when it arrived. */
  protected readonly held = signal<string | null>(null);
  private readonly run = new DictationRun();
  protected readonly recording = computed(() => this.run.phase() === "recording");
  protected readonly transcribing = computed(() => this.run.phase() === "transcribing");
  protected readonly level = (): number => this.run.level();
  protected readonly still =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  protected readonly busyBars = [
    { height: "h-1.5", delay: -600 },
    { height: "h-3", delay: -300 },
    { height: "h-3", delay: -150 },
    { height: "h-1.5", delay: 0 },
  ];

  /** Path of the page the last dictation began on. */
  private startedAt = "";
  private readonly router = inject(Router);
  /** This button asked for the whole row of its composer. */
  private askedRow = false;
  /** The key that started the dictation is still down. */
  private keyHeld = false;
  /** Set while the status, the settings and the microphone are asked for. */
  private starting = false;
  /** Goes up on each start and cancel: an older start gives up. */
  private generation = 0;
  private readonly insert = inject(DcfHarnessComposerInsertService);
  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange);
  private readonly mediaService = inject(NgxMediaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly settingsService = inject(DcfHarnessVoiceSettingsService);
  /** Transport provided by a host or a test; when absent, the seat inputs build the client. */
  private readonly injectedTransport = inject(VOICE_TRANSPORT, { optional: true });

  private transport(): VoiceTransport {
    return (
      this.injectedTransport ??
      new VoiceClient({
        baseUrl: this.apiBaseUrl(),
        token: this.apiToken(),
        locale: () => this.translate.currentLang,
      })
    );
  }

  protected readonly disabled = computed(() => {
    const status = this.status();
    // Not answered yet: a press asks again and says why it fails.
    return !!status && !status.enabled;
  });

  /** Accessible name and tooltip; why the browser is used is said once, also after a failure. */
  protected readonly label = computed(() => {
    const { text: error, whole } = this.notice();
    const status = this.status();
    if (!error && status && !status.enabled) return this.translate.instant("voice.mic.off");
    const said = error
      ? `${this.translate.instant("voice.mic.error")}: ${error}`
      : this.translate.instant(this.held() !== null ? "voice.mic.insertHere" : "voice.mic.idle");
    if (!status?.fallback || whole) return said;
    const reason = this.why(status.fallback);
    if (status.fallback === "voice.engine.noBrowser") return `${said} — ${reason}`;
    return `${said} — ${this.translate.instant("voice.engine.usingBrowser", { reason })}`;
  });

  /** The text of a reason of the server, with the name of the language to recognise. */
  private why(key: string): string {
    return this.translate.instant(key, { language: languageName(this.spoken(), this.translate.currentLang ?? "") });
  }

  /** What a screen reader is told. */
  protected readonly announcement = computed(() => {
    if (this.recording()) return this.translate.instant("voice.mic.live");
    if (this.transcribing()) return this.translate.instant("voice.mic.transcribing");
    return (
      this.controlNotice() ||
      this.notice().text ||
      (this.held() !== null ? this.translate.instant("voice.mic.kept") : "")
    );
  });

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark)
      );
    });
    effect(() => {
      // Asked when drawn, when the seat inputs change and when the settings change.
      this.apiBaseUrl();
      this.apiToken();
      this.settingsService.values();
      this.settingsService.installs();
      this.language();
      untracked(() => void this.refresh());
    });
    effect(() => {
      const recording = this.recording();
      // One flag for the application: the button of the chat with the focus always writes its state,
      // as a page behind cannot; one without it writes only to give back the row it took.
      if (!recording && !this.askedRow && !this.focused()) return;
      this.askedRow = recording;
      untracked(() => workspaceComposerMicExpanded.set(recording));
    });
    // Heard also by a page kept behind, whose effects do not run.
    this.router.events
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (!(event instanceof NavigationEnd) || !(this.starting || this.recording())) return;
        if (pathOf(event.urlAfterRedirects) === this.startedAt) return;
        this.cancel();
        this.releaseRow();
      });
    effect(() => {
      // The first message of an unstarted conversation keeps its id, so only another one differs.
      if (!this.recording()) return;
      const now = this.insert.captureInsertion()?.sessionId;
      this.sessionId();
      if (this.at && now !== undefined && now !== this.at.sessionId) untracked(() => this.cancel());
    });
    effect(() => {
      // The chat of the button lost the focus: what is being heard is for nobody.
      if (this.focused()) return;
      untracked(() => {
        if (this.starting || this.recording()) this.cancel();
      });
    });
    document.addEventListener("keydown", this.handleKeydown, true);
    document.addEventListener("keyup", this.handleKeyup, true);
    window.addEventListener("blur", this.handleBlur);
    document.addEventListener("visibilitychange", this.handleVisibility);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener("keydown", this.handleKeydown, true);
      document.removeEventListener("keyup", this.handleKeyup, true);
      window.removeEventListener("blur", this.handleBlur);
      document.removeEventListener("visibilitychange", this.handleVisibility);
      this.generation += 1;
      this.run.cancel();
      this.releaseRow();
    });
  }

  /**
   * Asks the status. An answer without `fallback` drops the sentence of an engine that failed, only
   * when that failure was already there as it was asked.
   * @returns {Promise<void>} resolved also when the request fails.
   */
  private async refresh(): Promise<void> {
    const asked = this.notice();
    try {
      const transport = this.transport();
      const status = await transport.status();
      if (status.fallback === "voice.engine.noLanguage") this.spoken.set((await transport.settings()).language);
      this.status.set(status);
      if (asked.whole && !status.fallback && this.notice() === asked) this.notice.set({ text: "" });
    } catch {
      // The next press asks again and says why.
    }
  }

  /** Opens the microphone with the settings of this moment. */
  protected async start(): Promise<void> {
    if (this.starting || this.run.phase() !== "idle") return;
    if (this.held() !== null) return this.insertHeld();
    const generation = ++this.generation;
    const at = this.insert.captureInsertion();
    this.starting = true;
    this.startedAt = pathOf(this.router.url);
    this.notice.set({ text: "" });
    this.controlNotice.set("");
    try {
      const transport = this.transport();
      const [status, settings] = await Promise.all([transport.status(), transport.settings()]);
      if (generation !== this.generation) return;
      this.spoken.set(settings.language);
      this.status.set(status);
      if (!status.enabled) return;
      this.at = at;
      await this.run.start({
        engine: status.resolved,
        locale: this.translate.currentLang,
        settings,
        transcribe: (samples, signal) => transport.transcribe(samples, signal),
        onEnd: (failure) => {
          if (!failure) return void this.stop();
          this.cancel();
          this.fail(failure);
        },
      });
    } catch (error: unknown) {
      if (generation === this.generation) this.fail(error);
    } finally {
      if (generation === this.generation) this.starting = false;
    }
  }

  private at: ComposerInsertionPoint | null = null;

  /** Keeps the keyboard here when a control it was on goes away, unless another chat has the focus. */
  private holdFocus(): void {
    if (this.focused()) keepFocus(this.host.nativeElement);
  }

  /** Gives back the whole row of the composer, when this button took it. */
  private releaseRow(): void {
    if (!this.askedRow) return;
    this.askedRow = false;
    workspaceComposerMicExpanded.set(false);
  }

  /** Ends the recording and puts its text in the draft. */
  protected async stop(): Promise<void> {
    if (this.run.phase() !== "recording") return;
    const generation = this.generation;
    try {
      const result = this.run.stop();
      // The row is gone at once; the busy button takes the keyboard while the text is produced.
      this.holdFocus();
      const { text } = await result;
      if (generation !== this.generation) return;
      if (text.trim()) {
        const session = this.sessionId() ?? this.at?.sessionId ?? this.insert.captureInsertion()?.sessionId;
        const outcome = await resolveVoiceControl(this.transport(), text, {
          ...(session ? { session } : {}),
        });
        if (generation !== this.generation) return;
        if (outcome.kind !== "dictation") {
          this.transcriptEvent.emit(text);
          this.announceControl(outcome);
          this.holdFocus();
          return;
        }
      }
      this.transcriptEvent.emit(text);
      if (text.trim() && !this.insert.insert(text, this.at ?? undefined)) this.held.set(text);
    } catch (error: unknown) {
      if (generation === this.generation) this.fail(error);
    } finally {
      this.holdFocus();
    }
  }

  /** Announce an executed control, an approval requirement or a refusal, and update the live region. */
  private announceControl(outcome: VoiceControlOutcome): void {
    const toast = getNgxToast();
    if (outcome.kind === "executed") {
      const message = this.translate.instant("voice.control.executed", { op: outcome.op });
      this.controlNotice.set(message);
      void toast.success(message);
      return;
    }
    if (outcome.kind === "approval") {
      const message = this.translate.instant("voice.control.approvalRequired", {
        op: outcome.op,
        reason: outcome.message,
      });
      this.controlNotice.set(message);
      void toast.warn(message);
      return;
    }
    if (outcome.kind === "refused") {
      const message = this.translate.instant("voice.control.refused", {
        op: outcome.op ?? "",
        reason: outcome.message,
      });
      this.controlNotice.set(message);
      void toast.error(message);
    }
  }

  /** Ends without a text and releases the microphone. */
  protected cancel(): void {
    this.generation += 1;
    this.starting = false;
    this.run.cancel();
    this.holdFocus();
  }

  /** Puts the kept text in the open conversation. */
  protected insertHeld(): void {
    const text = this.held();
    if (text === null) return;
    this.held.set(null);
    // With a point the chat consumes the request: a chat drawn later does not write it again.
    this.insert.insert(text, this.insert.captureInsertion() ?? undefined);
    this.holdFocus();
  }

  /** Says why, and asks the status again: an engine that failed is left out from now on. */
  private fail(error: unknown): void {
    let said: string;
    let whole: string | undefined;
    if (error instanceof VoiceCaptureError) {
      if (error.kind === "cancelled") return;
      whole = engineFailure(error.detail ?? "", (key, params) => this.translate.instant(key, params));
      said = whole ?? this.translate.instant(`voice.capture.${error.kind}`, { reason: error.detail ?? "" });
    } else said = reasonOf(error);
    // A refusal of the server may name why an engine is not usable by its translation key.
    this.notice.set({ text: said.replace(/voice\.engine\.\w+/g, (key) => this.why(key)), whole: !!whole });
    void this.refresh();
    void this.settingsService.askEngine();
  }

  /**
   * The key of the settings starts a recording while {@link focused}; the next press ends it, and in `hold` so does
   * letting it go. Escape cancels a recording. Enter and Space on the controls here stay theirs.
   * @param {KeyboardEvent} event - the document keydown, captured.
   * @returns {void}
   */
  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      // A dialog, a menu or a popup of the application owns Escape.
      if (!this.recording() || overlayOpen()) return;
      event.preventDefault();
      this.cancel();
      return;
    }
    const status = this.status();
    if (!status?.enabled || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
    if (event.code !== status.shortcut || event.repeat) return;
    if (/^(Enter|Space)$/.test(event.code) && this.host.nativeElement.contains(event.target as Node)) return;
    // A button whose chat has no focus still ends its own recording, and starts none.
    if (!this.recording() && !this.focused()) return;
    event.preventDefault();
    if (this.recording()) return void this.stop();
    if (this.starting || this.run.phase() !== "idle") return;
    this.keyHeld = true;
    void this.start();
  };

  /**
   * In `hold`, letting go of the key that started ends the recording; while the microphone is still
   * opening, nothing is recorded.
   * @param {KeyboardEvent} event - the document keyup, captured.
   * @returns {void}
   */
  private readonly handleKeyup = (event: KeyboardEvent): void => {
    const status = this.status();
    if (!this.keyHeld || event.code !== status?.shortcut) return;
    this.keyHeld = false;
    if (status.shortcutMode !== "hold") return;
    if (this.recording()) void this.stop();
    else if (this.starting) this.cancel();
  };

  /** The window lost the focus: a recording is cancelled. */
  private readonly handleBlur = (): void => {
    if (this.recording()) this.cancel();
  };

  /** The tab was hidden: a recording is cancelled. */
  private readonly handleVisibility = (): void => {
    if (document.hidden && this.recording()) this.cancel();
  };
}
