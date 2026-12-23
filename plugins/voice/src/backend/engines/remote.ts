/**
 * @module harness-voice/backend/engines/remote
 * @description One recording sent to an OpenAI compatible endpoint
 */
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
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
  /** Time the endpoint may take. */
  readonly timeoutMs: number;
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
 * Posts a body and reads the whole answer. `fetch` gives up on an answer that takes more than
 * 300 s to begin, which a long recording may; `node:http` waits until the signal, and follows no
 * redirect.
 */
function post(
  url: URL,
  headers: Record<string, string | number>,
  body: Buffer,
  signal: AbortSignal
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = send(url, { method: "POST", headers, signal }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    request.on("error", reject);
    request.end(body);
  });
}

/**
 * @description Sends one recording and answers its text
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
  const limit = AbortSignal.timeout(input.timeoutMs);
  try {
    // `Response` writes the multipart body and its boundary.
    const encoded = new Response(form);
    const body = Buffer.from(await encoded.arrayBuffer());
    const response = await post(
      new URL(transcriptionUrl(input.endpoint)),
      {
        "content-type": encoded.headers.get("content-type")!,
        "content-length": body.length,
        ...(input.key && { authorization: `Bearer ${input.key}` }),
      },
      body,
      AbortSignal.any([input.signal, limit])
    );
    if (response.status < 200 || response.status >= 300) {
      throw new VoiceTranscriptionError(`The endpoint answered HTTP ${response.status}`, 502);
    }
    const answer = JSON.parse(response.body) as { text?: unknown };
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
