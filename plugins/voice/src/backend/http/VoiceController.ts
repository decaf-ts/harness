import "reflect-metadata";
import { Controller, Get, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { VoiceStatusView } from "../../shared/models/VoiceSettings.js";
import type { VoiceService } from "../services/VoiceService.js";
import { localeOf } from "../engines/resolver.js";

function voiceService(): VoiceService {
  return Service.get<VoiceService>("harness-voice");
}

/**
 * @description Routes of the voice plugin
 * @summary `GET /voice/status`. The server records nothing: the browser captures and sends the
 * recording to `POST /voice/transcriptions`.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceController
 * @category Plugins
 */
@Controller("voice")
export class VoiceController {
  static readonly description =
    "Serves the voice dictation status.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Reports what a dictation can use
   * @param {unknown} [locale] - language tag of the application; anything else is ignored.
   * @return {Promise<VoiceStatusView>} the engines, the limits and the shortcut.
   */
  @Get("status")
  status(@Query("locale") locale?: unknown): Promise<VoiceStatusView> {
    return voiceService().status(localeOf(locale), this.context);
  }
}
