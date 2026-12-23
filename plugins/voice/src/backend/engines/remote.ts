/**
 * @module harness-voice/backend/engines/remote
 * @description One piece sent to an OpenAI compatible endpoint
 */
import { VoiceError, VoiceTranscriptionError } from "../../shared/errors.js";
import { toWav } from "./wav.js";

/** What one request needs. */
export interface RemoteRequest {
  readonly endpoint: string;
  readonly model: string;
  /** `auto` is not sent. */
  readonly language: string;
  readonly key?: string;
  readonly pcm: Buffer;
  readonly signal: AbortSignal;
  readonly timeoutMs?: number;
}

/** The address of the transcriptions of an endpoint given as a host, a `/v1` base or in full. */
export function transcriptionUrl(endpoint: string): string {
  const url = new URL(endpoint);
  const path = url.pathname.replace(/\/+$/, "");
  if (!path) url.pathname = "/v1/audio/transcriptions";
  else url.pathname = path.endsWith("/audio/transcriptions") ? path : `${path}/audio/transcriptions`;
  return url.href;
}

/**
 * @description Sends one piece and answers its text
 * @summary No redirect is followed, so the audio and the key go only to the saved address.
 * @param {RemoteRequest} input - endpoint, model, key and audio.
 * @return {Promise<string>} the text.
 * @throws {VoiceTranscriptionError} 502 the endpoint fails; 504 no answer in time.
 */
export async function transcribeRemote(input: RemoteRequest): Promise<string> {
  const form = new FormData();
  form.set("file", new Blob([Uint8Array.from(toWav(input.pcm))], { type: "audio/wav" }), "recording.wav");
  form.set("model", input.model);
  if (input.language !== "auto") form.set("language", input.language);
  const limit = AbortSignal.timeout(input.timeoutMs ?? 120_000);
  try {
    const response = await fetch(transcriptionUrl(input.endpoint), {
      method: "POST",
      redirect: "manual",
      headers: input.key ? { authorization: `Bearer ${input.key}` } : {},
      body: form,
      signal: AbortSignal.any([input.signal, limit]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new VoiceTranscriptionError(`The endpoint answered HTTP ${response.status}`, 502);
    }
    const answer = (await response.json()) as { text?: unknown };
    if (typeof answer?.text !== "string") throw new VoiceTranscriptionError("The endpoint answered no text", 502);
    return answer.text.trim();
  } catch (error: unknown) {
    if (error instanceof VoiceError) throw error;
    if (input.signal.aborted) throw new VoiceError("Transcription cancelled", "VoiceCancelledError", 499);
    if (limit.aborted) throw new VoiceTranscriptionError("The endpoint gave no answer in time", 504);
    // The message of a failed request may carry the address: it is not repeated.
    throw new VoiceTranscriptionError("The endpoint could not be reached", 502);
  }
}
