/**
 * @module harness-voice/ui/transport/voice.client
 * @description HTTP client of the voice plugin UI.
 * @summary The mic button asks `GET /voice/status` and the settings, and sends each recording to
 * `POST /voice/transcriptions`. The transcript goes straight into the composer: it is never kept
 * in a store.
 */
import { InjectionToken, inject } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type { VoiceGpuView, VoiceModelView } from "../../shared/catalog";
import type { VoiceHealthView, VoiceInstallState } from "../../shared/health";
import type { VoiceSettings, VoiceStatusView } from "../../shared/models/VoiceSettings";

/**
 * The routes the mic button asks. A host (or a test) may provide its own through
 * {@link VOICE_TRANSPORT}; the default client is built from the seat inputs.
 * @interface VoiceTransport
 * @category Plugins
 */
export interface VoiceTransport {
  status(): Promise<VoiceStatusView>;
  settings(): Promise<VoiceSettings>;
  /** The text of one recording: 16 kHz mono PCM16. */
  transcribe(samples: Int16Array, signal?: AbortSignal): Promise<{ text: string; engine: string }>;
}

/** Overrides the transport of the mic button; optional, so the seat inputs build the default. */
export const VOICE_TRANSPORT = new InjectionToken<VoiceTransport>("harness-voice.transport");

/**
 * The routes the settings section asks.
 * @interface VoiceSettingsTransport
 * @category Plugins
 */
export interface VoiceSettingsTransport {
  status(): Promise<VoiceStatusView>;
  settings(): Promise<VoiceSettings>;
  save(patch: Partial<VoiceSettings>): Promise<VoiceSettings>;
  gpu(): Promise<VoiceGpuView>;
  setGpu(on: boolean): Promise<VoiceGpuView>;
  /** Removes the downloaded driver packs from the disk. */
  removeGpu(): Promise<VoiceGpuView>;
  models(): Promise<VoiceModelView[]>;
  /** `replace`: Whisper models the server removes once this one is ready. */
  installModel(id: string, replace?: string[]): Promise<VoiceInstallState>;
  /** Links the file OpenWhispr already downloaded instead of downloading it. */
  importModel(id: string): Promise<VoiceInstallState>;
  cancelModel(id: string): Promise<VoiceInstallState>;
  removeModel(id: string): Promise<VoiceInstallState>;
  health(): Promise<VoiceHealthView>;
  fix(id: string): Promise<VoiceInstallState>;
  cancelFix(id: string): Promise<VoiceInstallState>;
  /** The text of one recording: 16 kHz mono PCM16. */
  transcribe(samples: Int16Array, signal?: AbortSignal): Promise<{ text: string; engine: string }>;
}

/** The transport of the settings section: a client on the address and token of the application. */
export const VOICE_SETTINGS_TRANSPORT = new InjectionToken<VoiceSettingsTransport>("harness-voice.settings-transport", {
  providedIn: "root",
  factory: () => {
    const translate = inject(TranslateService, { optional: true });
    return new VoiceClient({
      baseUrl: inject(HARNESS_UI_API_BASE),
      token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
      locale: () => translate?.currentLang,
    });
  },
});

/** Settings of the client. */
export interface VoiceClientOptions {
  /** Address of the server, without the trailing slash. */
  readonly baseUrl: string;
  /** Bearer token, when configured. */
  readonly token?: string;
  /** Fetch implementation; the global one by default. */
  readonly fetchImpl?: typeof fetch;
  /** Language of the application, read at each call and sent with the status and the recordings. */
  readonly locale?: () => string | undefined;
}

/**
 * @description Client of the `/voice` routes
 * @summary Rejects with the message of the server when a route refuses.
 * @class VoiceClient
 * @implements VoiceTransport
 * @implements VoiceSettingsTransport
 * @category Plugins
 */
export class VoiceClient implements VoiceTransport, VoiceSettingsTransport {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly locale?: () => string | undefined;

  constructor({ baseUrl, token, fetchImpl, locale }: VoiceClientOptions) {
    this.locale = locale;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = token || undefined;
    // Resolved at call time: a fetch replaced later (a test stub, a polyfill) is honoured.
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
  }

  /**
   * @description Reports the dictation status
   * @return {Promise<VoiceStatusView>} the engines and the limits.
   */
  async status(): Promise<VoiceStatusView> {
    return this.call<VoiceStatusView>("GET", this.localized("status"));
  }

  settings(): Promise<VoiceSettings> {
    return this.call("GET", "settings");
  }

  save(patch: Partial<VoiceSettings>): Promise<VoiceSettings> {
    return this.call("PUT", "settings", patch);
  }

  gpu(): Promise<VoiceGpuView> {
    return this.call("GET", "gpu");
  }

  setGpu(on: boolean): Promise<VoiceGpuView> {
    return this.call("POST", `gpu/${on ? "enable" : "disable"}`);
  }

  removeGpu(): Promise<VoiceGpuView> {
    return this.call("POST", "gpu/remove");
  }

  async models(): Promise<VoiceModelView[]> {
    return (await this.call<{ items: VoiceModelView[] }>("GET", "models")).items;
  }

  installModel(id: string, replace?: string[]): Promise<VoiceInstallState> {
    return this.call("POST", `models/${encodeURIComponent(id)}/install`, replace && { replace });
  }

  importModel(id: string): Promise<VoiceInstallState> {
    return this.call("POST", `models/${encodeURIComponent(id)}/import`);
  }

  cancelModel(id: string): Promise<VoiceInstallState> {
    return this.call("POST", `models/${encodeURIComponent(id)}/cancel`);
  }

  removeModel(id: string): Promise<VoiceInstallState> {
    return this.call("DELETE", `models/${encodeURIComponent(id)}`);
  }

  health(): Promise<VoiceHealthView> {
    return this.call("GET", "health");
  }

  fix(id: string): Promise<VoiceInstallState> {
    return this.call("POST", `health/${encodeURIComponent(id)}/fix`);
  }

  cancelFix(id: string): Promise<VoiceInstallState> {
    return this.call("POST", `health/${encodeURIComponent(id)}/cancel`);
  }

  async transcribe(samples: Int16Array, signal?: AbortSignal): Promise<{ text: string; engine: string }> {
    // The samples as they are in memory: little endian on every machine that runs this.
    const bytes = new Uint8Array(samples.buffer as ArrayBuffer, samples.byteOffset, samples.byteLength);
    // The server answers within two times the audio (at least two minutes); this gives it 30 s more,
    // so a server that never answers still ends the wait of the screen.
    const limitMs = Math.max(120_000, Math.ceil((samples.length / 16) * 2)) + 30_000;
    const timer = new AbortController();
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      timer.abort();
    }, limitMs);
    const bound = signal ? AbortSignal.any([signal, timer.signal]) : timer.signal;
    try {
      return await this.call("POST", this.localized("transcriptions"), bytes, bound);
    } catch (error: unknown) {
      if (timedOut) throw new HarnessError("The voice server gave no answer in time", "VoiceClientError", 504);
      throw error;
    } finally {
      clearTimeout(limit);
    }
  }

  /** The route with `?locale=` of the application, when it has one. */
  private localized(route: string): string {
    const locale = this.locale?.();
    return locale ? `${route}?locale=${encodeURIComponent(locale)}` : route;
  }

  private async call<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    route: string,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<T> {
    let response: Response;
    const raw = body instanceof Uint8Array;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/voice/${route}`, {
        method,
        headers: {
          accept: "application/json",
          ...(body !== undefined && { "content-type": raw ? "application/octet-stream" : "application/json" }),
          ...(this.token && { Authorization: `Bearer ${this.token}` }),
        },
        ...(body !== undefined && { body: raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }),
        ...(signal && { signal }),
      });
    } catch (error: unknown) {
      throw new HarnessError(
        `The voice server did not answer: ${error instanceof Error ? error.message : String(error)}`,
        "VoiceClientError",
        503
      );
    }
    const answer: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const reason =
        typeof answer === "object" && answer !== null
          ? ((answer as { message?: unknown; error?: unknown }).message ??
            (answer as { error?: unknown }).error)
          : undefined;
      throw new HarnessError(
        typeof reason === "string" && reason ? reason : `The voice ${route} failed (${response.status})`,
        "VoiceClientError",
        response.status
      );
    }
    return answer as T;
  }
}
