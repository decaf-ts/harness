import "reflect-metadata";
import type { IncomingMessage } from "node:http";
import { Controller, HttpCode, Post, Query, Req, Res } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { VoiceTranscriptionError } from "../../shared/errors.js";
import { localeOf } from "../engines/resolver.js";
import { VOICE_MAX_RECORDING_BYTES, VOICE_MAX_SECONDS_LIMIT } from "../../shared/models/VoiceSettings.js";
import type { VoiceTranscription, VoiceTranscriptionService } from "../services/VoiceTranscriptionService.js";

/** The part of the answer that tells the caller went away. */
interface VoiceHttpResponse {
  readonly writableFinished?: boolean;
  once(event: "close", listener: () => void): void;
}

/**
 * The raw body of a recording. Type and length are checked before a byte is read, then counted
 * while reading.
 */
async function readRecording(request: IncomingMessage): Promise<Buffer> {
  const type = String(request.headers["content-type"] ?? "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/octet-stream") {
    throw new VoiceTranscriptionError("The body must be application/octet-stream", 415);
  }
  const tooLarge = () => new VoiceTranscriptionError(`A recording has at most ${VOICE_MAX_SECONDS_LIMIT} seconds`, 413);
  if (Number(request.headers["content-length"] ?? 0) > VOICE_MAX_RECORDING_BYTES) throw tooLarge();
  const chunks: Buffer[] = [];
  let size = 0;
  // Leaving the loop must not destroy the socket, or the 413 is never delivered.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += (chunk as Buffer).length;
    if (size > VOICE_MAX_RECORDING_BYTES) throw tooLarge();
    chunks.push(chunk as Buffer);
  }
  if (!request.complete) throw new VoiceTranscriptionError("The body was cut short", 400);
  return Buffer.concat(chunks);
}

/**
 * @description The route of the recordings
 * @summary `POST /voice/transcriptions` takes the raw 16 kHz mono PCM16LE of one whole recording
 * (`application/octet-stream`, at most 600 seconds), takes `?locale=<language of the application>`
 * and answers `{ text, engine, device }`, with
 * the guard of `GET /voice/status`: the audio comes from the browser of the caller.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceTranscriptionController
 * @category Plugins
 */
@Controller("voice/transcriptions")
export class VoiceTranscriptionController {
  static readonly description = "Turns one recording into text.";

  constructor(private readonly context: DecafRequestContext) {}

  /** The text of one recording; a caller that goes away ends the work. `?locale=` is the language of the application. */
  @Post()
  @HttpCode(200)
  async transcribe(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: VoiceHttpResponse,
    @Query("locale") locale?: unknown
  ): Promise<VoiceTranscription> {
    const caller = new AbortController();
    response.once("close", () => {
      if (!response.writableFinished) caller.abort();
    });
    const audio = await readRecording(request);
    return Service.get<VoiceTranscriptionService>("harness-voice-transcription").transcribe(
      audio,
      caller.signal,
      localeOf(locale),
      this.context
    );
  }
}
