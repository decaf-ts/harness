/**
 * @module harness-voice/ui/transport/voice.client
 * @description HTTP client of the voice plugin UI.
 * @summary The mic button asks `GET /voice/status`, toggles with `POST /voice/start`,
 * `POST /voice/stop` and `POST /voice/cancel`. The transcript text comes only in the answer
 * of a stop and is inserted straight into the composer: it is never kept in a store.
 */
import { InjectionToken } from "@angular/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import type { VoiceStatusView } from "../../shared/models/VoiceSettings";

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
 * @category Plugins
 */
export class VoiceClient implements VoiceTransport {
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

  private async call<T>(method: "GET" | "POST", route: string, body?: unknown): Promise<T> {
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
