import "reflect-metadata";
import { Body, Controller, Get, Post, Put, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { VoiceSettings, VoiceStatusView } from "../../shared/models/VoiceSettings.js";
import type { VoiceService } from "../services/VoiceService.js";
import type { VoiceSettingsService } from "../services/VoiceSettingsService.js";
import { decideVoiceAccess } from "../loopback.js";
import { VoiceForbiddenError } from "../../shared/errors.js";

/** Request carrying the peer socket address, as Nest hands it over. */
interface VoiceHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

function voiceService(): VoiceService {
  return Service.get<VoiceService>("harness-voice");
}

function settingsService(): VoiceSettingsService {
  return Service.get<VoiceSettingsService>("harness-voice-settings");
}

/**
 * @description Routes of the voice plugin
 * @summary `GET /voice/status`, `POST /voice/start`, `POST /voice/stop` (answers
 * `{ text }`), `POST /voice/cancel`, and `GET`/`PUT /voice/settings` for the settings page.
 * Start, stop and cancel are machine actions — they open the microphone — so they answer
 * only to the machine itself, by the peer socket address; the status and the settings are
 * readable and writable like those of every plugin.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceController
 * @category Plugins
 */
@Controller("voice")
export class VoiceController {
  static readonly description =
    "Serves the voice dictation routes: status, start, stop, cancel and the settings.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Asserts the caller is the machine itself
   * @param {VoiceHttpRequest} request - request carrying the peer socket address.
   * @return {void}
   * @throws {VoiceForbiddenError} (403) for a non-loopback or absent peer.
   */
  private assertLocal(request: VoiceHttpRequest): void {
    const access = decideVoiceAccess(request?.socket?.remoteAddress);
    if (!access.allowed) throw new VoiceForbiddenError(access.reason ?? "Recording is only allowed from the local machine");
  }

  /**
   * @description Reports the state of the dictation service
   * @return {Promise<VoiceStatusView>} phase, availability and the running recording.
   */
  @Get("status")
  status(): Promise<VoiceStatusView> {
    return voiceService().status(this.context);
  }

  /**
   * @description Starts one recording from the microphone of the machine
   * @param {VoiceHttpRequest} request - request carrying the peer socket address.
   * @return {Promise<VoiceStatusView>} the status right after the recording started.
   */
  @Post("start")
  start(@Req() request: VoiceHttpRequest): Promise<VoiceStatusView> {
    this.assertLocal(request);
    return voiceService().start(this.context);
  }

  /**
   * @description Stops the recording and answers its transcript text
   * @summary A body may name the id of the recording (`{ "id": "..." }`, as the start answer
   * and the status carry it): an id that is not the present one refuses. A stop without a
   * body keeps the old behaviour.
   * @param {VoiceHttpRequest} request - request carrying the peer socket address.
   * @param {{ id?: string }} [body] - optional id of the recording.
   * @return {Promise<{ text: string }>} the transcript text, possibly empty.
   */
  @Post("stop")
  async stop(
    @Req() request: VoiceHttpRequest,
    @Body() body?: { id?: string }
  ): Promise<{ text: string }> {
    this.assertLocal(request);
    return { text: await voiceService().stop(body?.id, this.context) };
  }

  /**
   * @description Cancels the recording without a transcript
   * @param {VoiceHttpRequest} request - request carrying the peer socket address.
   * @return {Promise<{ cancelled: boolean }>} confirmation.
   */
  @Post("cancel")
  async cancel(@Req() request: VoiceHttpRequest): Promise<{ cancelled: boolean }> {
    this.assertLocal(request);
    await voiceService().cancel(this.context);
    return { cancelled: true };
  }

  /**
   * @description Reads the voice settings
   * @return {Promise<VoiceSettings>} the settings row; the reference of the key, never the key.
   */
  @Get("settings")
  readSettings(): Promise<VoiceSettings> {
    return settingsService().get(this.context);
  }

  /**
   * @description Saves the voice settings
   * @param {unknown} body - fields to change.
   * @return {Promise<VoiceSettings>} settings after the change.
   */
  @Put("settings")
  saveSettings(@Body() body: unknown): Promise<VoiceSettings> {
    return settingsService().update(body, this.context);
  }
}
