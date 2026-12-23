/**
 * @module harness-voice/ui/helpers/dictation
 * @description One dictation: the capture, the cuts, the pieces and the text.
 * @summary Shared by the capture test of the settings and by the microphone of the chat, so the test
 * proves what the chat does. The samples are cut at pauses, each piece goes in order to the server,
 * and the texts are joined. With the engine of the browser no audio leaves it: a microphone is
 * opened only for the level, on the system default, which is the one the browser hears.
 */
import { signal } from "@angular/core";
import { cutAtPauses } from "../../shared/audio/cut";
import { joinPieces } from "../../shared/audio/join";
import type { VoiceEngineId, VoiceLanguage } from "../../shared/models/VoiceSettings";
import { BrowserSpeech } from "./browser-speech";
import { VoiceCaptureError } from "./capture-error";
import { VoiceRecorder, VOICE_SAMPLE_RATE, type VoiceCaptureSettings } from "./recorder";

/** Time between two looks at the level. */
const LEVEL_MS = 100;

/** The settings a dictation reads. */
export interface DictationSettings extends VoiceCaptureSettings {
  readonly language: VoiceLanguage;
  readonly maxRecordingSeconds: number;
  /** Silence that ends the recording; 0 never does. */
  readonly silenceSeconds: number;
  /** Level over which sound is voice. */
  readonly noiseGate: number;
}

/** What one dictation needs. */
export interface DictationOptions {
  /** The engine that will be used, as the status of the server resolved it. */
  readonly engine: VoiceEngineId;
  /** Language of the application: what the browser listens in when none is chosen. */
  readonly locale?: string;
  readonly settings: DictationSettings;
  /** Sends one piece: base64 of 16 kHz mono PCM16. */
  readonly transcribe: (pcm: string, signal: AbortSignal) => Promise<{ text: string; engine: string }>;
  /** The recording has to end: silence, the longest duration, or a failure. The caller then calls `stop` or `cancel`. */
  readonly onEnd?: (failure?: VoiceCaptureError) => void;
}

/** The text of a dictation; `missed` counts the pieces that were not transcribed. */
export interface DictationResult {
  text: string;
  engine: string;
  missed: number;
}

/** Where a dictation is. */
export type DictationPhase = "idle" | "recording" | "transcribing";

/** Base64 of the samples, little endian. */
function encode(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
}

/**
 * @description One dictation at a time
 * @class DictationRun
 */
export class DictationRun {
  readonly phase = signal<DictationPhase>("idle");
  /** The text while the browser listens. */
  readonly live = signal("");
  private recorder?: VoiceRecorder;
  private speech?: BrowserSpeech;
  private options?: DictationOptions;
  private abort?: AbortController;
  private meter?: ReturnType<typeof setInterval>;
  private limit?: ReturnType<typeof setTimeout>;
  private heard = 0;

  /**
   * @description Opens the microphone; with the engine of the browser one for the level, then the recognition
   * @summary A level microphone that fails for another reason than the permission leaves the
   * recognition going, with level 0.
   * @param {DictationOptions} options - engine, settings and the transport of the pieces.
   * @return {Promise<void>} once it listens.
   * @throws {VoiceCaptureError} what kept it from listening; `cancelled` when cancelled meanwhile.
   */
  async start(options: DictationOptions): Promise<void> {
    this.cancel();
    const abort = new AbortController();
    this.abort = abort;
    this.options = options;
    this.live.set("");
    this.heard = Infinity;
    const { settings } = options;
    let ended = false;
    const end = (failure?: VoiceCaptureError): void => {
      if (ended || abort.signal.aborted) return;
      ended = true;
      this.clearTimers();
      options.onEnd?.(failure);
    };
    try {
      if (options.engine === "browser") {
        // A browser that cannot recognise is asked for no microphone (DSH `MicButton.tsx`).
        BrowserSpeech.api();
        const meter = new VoiceRecorder();
        this.recorder = meter;
        try {
          // First the level: it asks the permission.
          await meter.preview({ ...settings, device: "" }, () => meter.release());
          if (abort.signal.aborted) throw new VoiceCaptureError("cancelled");
        } catch (error: unknown) {
          if (abort.signal.aborted) throw new VoiceCaptureError("cancelled");
          if (error instanceof VoiceCaptureError && (error.kind === "denied" || error.kind === "notSecure")) throw error;
          meter.release();
        }
        this.speech = new BrowserSpeech();
        const language = settings.language === "auto" ? options.locale || navigator.language : settings.language;
        this.speech.start(language, {
          live: (text) => {
            this.heard = Date.now();
            this.live.set(text);
          },
          heard: () => (this.heard = Date.now()),
          ended: end,
        });
      } else {
        const recorder = new VoiceRecorder();
        this.recorder = recorder;
        await recorder.start(settings, () => end(new VoiceCaptureError("interrupted")));
        if (abort.signal.aborted) throw new VoiceCaptureError("cancelled");
      }
    } catch (error: unknown) {
      if (this.abort === abort) this.cancel();
      throw error;
    }
    this.phase.set("recording");
    // The browser may still be asking for the permission: its silence counts from when it listens.
    if (options.engine !== "browser") this.heard = Date.now();
    const silence = settings.silenceSeconds * 1000;
    if (silence > 0) {
      this.meter = setInterval(() => {
        // With the browser the level only draws the bars: the speech it told of or recognised is what was heard.
        if (options.engine !== "browser" && this.level() > settings.noiseGate) this.heard = Date.now();
        else if (Date.now() - this.heard >= silence) end();
      }, LEVEL_MS);
    }
    this.limit = setTimeout(() => end(), settings.maxRecordingSeconds * 1000);
  }

  /** Level of the microphone now, 0 to 1; 0 while none is open. */
  level(): number {
    return this.recorder?.level() ?? 0;
  }

  /**
   * @description Ends the recording and answers its text
   * @return {Promise<DictationResult>} the text of the pieces that were transcribed.
   * @throws {VoiceCaptureError} `cancelled`, or `refused` when no piece was transcribed.
   */
  async stop(): Promise<DictationResult> {
    const { options, abort, recorder, speech } = this;
    if (!options || !abort || this.phase() !== "recording") throw new VoiceCaptureError("cancelled");
    this.clearTimers();
    this.phase.set("transcribing");
    const check = (): void => {
      if (abort.signal.aborted) throw new VoiceCaptureError("cancelled");
    };
    try {
      if (speech) {
        // Both end together; the recording is over.
        recorder?.release();
        const text = await speech.stop();
        check();
        return { text, engine: "browser", missed: 0 };
      }
      const { settings } = options;
      const samples = await recorder!.stop(settings.maxRecordingSeconds);
      check();
      const limit = settings.maxRecordingSeconds * VOICE_SAMPLE_RATE;
      const texts: { text: string; overlapMs: number }[] = [];
      let engine: string = options.engine;
      let missed = 0;
      let reason = "";
      for (const piece of cutAtPauses(samples.subarray(0, limit), { noiseThreshold: settings.noiseGate })) {
        const pcm = encode(piece.samples);
        let text = "";
        for (let attempt = 1; ; attempt += 1) {
          try {
            const answer = await options.transcribe(pcm, abort.signal);
            ({ text, engine } = answer);
            break;
          } catch (error: unknown) {
            check();
            if (attempt < 2) continue;
            missed += 1;
            reason = error instanceof Error ? error.message : String(error);
            break;
          }
        }
        check();
        texts.push({ text, overlapMs: piece.overlapMs });
      }
      if (missed && missed === texts.length) throw new VoiceCaptureError("refused", reason);
      return { text: joinPieces(texts), engine, missed };
    } finally {
      if (this.abort === abort) {
        this.recorder = this.speech = undefined;
        this.phase.set("idle");
      }
    }
  }

  /** Releases the microphone and drops what is waiting; no text comes. */
  cancel(): void {
    this.abort?.abort();
    this.abort = undefined;
    this.clearTimers();
    this.recorder?.release();
    this.speech?.abort();
    this.recorder = this.speech = undefined;
    this.live.set("");
    this.phase.set("idle");
  }

  private clearTimers(): void {
    clearInterval(this.meter);
    clearTimeout(this.limit);
  }
}
