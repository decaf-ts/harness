import "reflect-metadata";
import { Body, Controller, Get, Put, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { VoiceSettings, VoiceStatusView } from "../../shared/models/VoiceSettings.js";
import type { VoiceService } from "../services/VoiceService.js";
import { localeOf } from "../engines/resolver.js";
import type { VoiceSettingsService } from "../services/VoiceSettingsService.js";

function voiceService(): VoiceService {
  return Service.get<VoiceService>("harness-voice");
}

function settingsService(): VoiceSettingsService {
  return Service.get<VoiceSettingsService>("harness-voice-settings");
}

/**
 * @description Routes of the voice plugin
 * @summary `GET /voice/status` and `GET`/`PUT /voice/settings`. The server records nothing: the
 * browser captures and sends the recording to `POST /voice/transcriptions`.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class VoiceController
 * @category Plugins
 */
@Controller("voice")
export class VoiceController {
  static readonly description =
    "Serves the voice dictation status and settings.";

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
