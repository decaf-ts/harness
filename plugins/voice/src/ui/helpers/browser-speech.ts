/**
 * @module harness-voice/ui/helpers/browser-speech
 * @description The speech recognition of the browser, with the text while it listens.
 */
import { assertSecureContext, VoiceCaptureError, type VoiceCaptureFailure } from "./capture-error";

/** Longest wait for the browser to end after `stop`. */
const END_LIMIT_MS = 3000;

interface SpeechResultEvent {
  readonly results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
}

interface SpeechApi {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

/** What the listener is told. */
export interface BrowserSpeechListener {
  /** The text so far, at each result. */
  live(text: string): void;
  /** The browser stopped listening by itself, or failed. */
  ended(failure?: VoiceCaptureError): void;
}

/** `aborted` and `no-speech` are not failures. */
const FAILURES: Readonly<Record<string, VoiceCaptureFailure>> = {
  "not-allowed": "denied",
  "service-not-allowed": "denied",
  "audio-capture": "missing",
  network: "refused",
  "language-not-supported": "refused",
};

/**
 * @description One listening of the browser
 * @summary No audio goes to our server: the browser recognises by itself.
 * @class BrowserSpeech
 */
export class BrowserSpeech {
  private api?: SpeechApi;
  private text = "";
  private done?: () => void;

  /**
   * @description Starts listening
   * @param {string} language - BCP-47 tag.
   * @param {BrowserSpeechListener} listener - what hears the text and the end.
   * @throws {VoiceCaptureError} `notSecure` or `noRecognition`.
   */
  start(language: string, listener: BrowserSpeechListener): void {
    assertSecureContext();
    const scope = globalThis as unknown as {
      SpeechRecognition?: new () => SpeechApi;
      webkitSpeechRecognition?: new () => SpeechApi;
    };
    const Api = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
    if (!Api) throw new VoiceCaptureError("noRecognition");
    const api = new Api();
    let failure: VoiceCaptureError | undefined;
    api.lang = language;
    api.continuous = true;
    api.interimResults = true;
    api.onresult = (event) => {
      this.text = Array.from(event.results, (result) => result[0]?.transcript?.trim() ?? "")
        .filter(Boolean)
        .join(" ");
      listener.live(this.text);
    };
    api.onerror = (event) => {
      const kind = FAILURES[event.error ?? ""];
      if (kind) failure = new VoiceCaptureError(kind, event.error);
    };
    api.onend = () => {
      this.api = undefined;
      if (this.done) this.done();
      else listener.ended(failure);
    };
    this.api = api;
    api.start();
  }

  /** Ends the listening and answers all the text. */
  async stop(): Promise<string> {
    const api = this.api;
    if (api) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((resolve) => {
        this.done = resolve;
        timer = setTimeout(resolve, END_LIMIT_MS);
        api.stop();
      });
      clearTimeout(timer);
    }
    return this.text;
  }

  /** Stops at once; nothing more is heard. */
  abort(): void {
    const api = this.api;
    this.api = undefined;
    if (!api) return;
    api.onresult = api.onerror = api.onend = null;
    api.abort();
    this.done?.();
  }
}
