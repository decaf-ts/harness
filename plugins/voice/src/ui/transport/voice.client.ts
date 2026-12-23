/**
 * @module harness-voice/ui/transport/voice.client
 * @description HTTP client of the voice plugin UI.
 * @summary The mic button asks `GET /voice/status`, toggles with `POST /voice/start`,
 * `POST /voice/stop` and `POST /voice/cancel`. The transcript text comes only in the answer
 * of a stop and is inserted straight into the composer: it is never kept in a store.
 */
import { InjectionToken, inject } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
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
  start(): Promise<VoiceStatusView>;
  /** Stops the recording; `id` names the one this caller started, and a stale id refuses. */
  stop(id?: string): Promise<string>;
  cancel(): Promise<void>;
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
  models(): Promise<VoiceModelView[]>;
  installModel(id: string): Promise<VoiceInstallState>;
  cancelModel(id: string): Promise<VoiceInstallState>;
  removeModel(id: string): Promise<VoiceInstallState>;
  health(): Promise<VoiceHealthView>;
  fix(id: string): Promise<VoiceInstallState>;
  cancelFix(id: string): Promise<VoiceInstallState>;
  /** The text of one piece: base64 of 16 kHz mono PCM16. */
  transcribe(pcm: string, signal?: AbortSignal): Promise<{ text: string; engine: string }>;
}

/** The transport of the settings section: a client on the address and token of the application. */
export const VOICE_SETTINGS_TRANSPORT = new InjectionToken<VoiceSettingsTransport>("harness-voice.settings-transport", {
  providedIn: "root",
  factory: () =>
    new VoiceClient({
      baseUrl: inject(HARNESS_UI_API_BASE),
      token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
    }),
});

/** Settings of the client. */
export interface VoiceClientOptions {
  /** Address of the server, without the trailing slash. */
  readonly baseUrl: string;
  /** Bearer token, when configured. */
  readonly token?: string;
  /** Fetch implementation; the global one by default. */
  readonly fetchImpl?: typeof fetch;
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

  constructor({ baseUrl, token, fetchImpl }: VoiceClientOptions) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = token || undefined;
    // Resolved at call time: a fetch replaced later (a test stub, a polyfill) is honoured.
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
  }

  /**
   * @description Reports the dictation status
   * @return {Promise<VoiceStatusView>} phase, availability and the running recording.
   */
  async status(): Promise<VoiceStatusView> {
    return this.call<VoiceStatusView>("GET", "status");
  }

  /**
   * @description Starts one recording
   * @return {Promise<VoiceStatusView>} the status right after the recording started.
   */
  async start(): Promise<VoiceStatusView> {
    return this.call<VoiceStatusView>("POST", "start");
  }

  /**
   * @description Stops the recording and answers its transcript text
   * @summary `id` names the recording this caller started; a stop without one keeps the old
   * behaviour.
   * @param {string} [id] - id of the recording, as the start answer carried it.
   * @return {Promise<string>} the transcript text, possibly empty.
   */
  async stop(id?: string): Promise<string> {
    const answer = await this.call<{ text: string }>("POST", "stop", id ? { id } : undefined);
    return answer.text;
  }

  /**
   * @description Cancels the recording without a transcript
   * @return {Promise<void>} resolves once the server handed the cancellation over.
   */
  async cancel(): Promise<void> {
    await this.call<{ cancelled: boolean }>("POST", "cancel");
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

  async models(): Promise<VoiceModelView[]> {
    return (await this.call<{ items: VoiceModelView[] }>("GET", "models")).items;
  }

  installModel(id: string): Promise<VoiceInstallState> {
    return this.call("POST", `models/${encodeURIComponent(id)}/install`);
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

  transcribe(pcm: string, signal?: AbortSignal): Promise<{ text: string; engine: string }> {
    return this.call("POST", "transcriptions", { pcm }, signal);
  }

  private async call<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    route: string,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/voice/${route}`, {
        method,
        headers: {
          accept: "application/json",
          ...(body !== undefined && { "content-type": "application/json" }),
          ...(this.token && { Authorization: `Bearer ${this.token}` }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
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
