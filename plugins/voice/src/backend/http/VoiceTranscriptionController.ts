import "reflect-metadata";
import { Body, Controller, HttpCode, Post, Res } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { VoiceTranscription, VoiceTranscriptionService } from "../services/VoiceTranscriptionService.js";

/** The part of the answer that tells the caller went away. */
interface VoiceHttpResponse {
  readonly writableFinished?: boolean;
  once(event: "close", listener: () => void): void;
}

/**
 * @description The route of the pieces of a recording
 * @summary `POST /voice/transcriptions` takes `{ pcm }` and answers `{ text, engine, device }`,
 * with the guard of `GET /voice/status`: the audio comes from the browser of the caller.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceTranscriptionController
 * @category Plugins
 */
@Controller("voice/transcriptions")
export class VoiceTranscriptionController {
  static readonly description = "Turns one piece of a recording into text.";

  constructor(private readonly context: DecafRequestContext) {}

  /** The text of one piece; a caller that goes away ends the work. */
  @Post()
  @HttpCode(200)
  transcribe(
    @Body() body: { pcm?: unknown } | undefined,
    @Res({ passthrough: true }) response: VoiceHttpResponse
  ): Promise<VoiceTranscription> {
    const caller = new AbortController();
    response.once("close", () => {
      if (!response.writableFinished) caller.abort();
    });
    return Service.get<VoiceTranscriptionService>("harness-voice-transcription").transcribe(
      body?.pcm,
      caller.signal,
      this.context
    );
  }
}
